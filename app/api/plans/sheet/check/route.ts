import { NextResponse } from "next/server";
import { z } from "zod";

import { aiLimitReached, aiLimitResponse, canUseAssistant } from "@/lib/ai/assistant/access";
import { Refusal } from "@/lib/errors/refusal";
import { googleConfig } from "@/lib/google/oauth";
import { planOperationContext } from "@/lib/services/finance-plan-operations";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";
import { CheckCancelled, checkPlanSheet } from "@/lib/services/plan-sheet-service";
import { idSchema } from "@/schemas/common";
import type { PlanSheetCheckEvent } from "@/types/plan-sheet";

/**
 * Checks a plan's attached spreadsheet for differences. A route rather than a
 * server action because the comparison is a model call that can take a
 * minute, and a page fires it in the background after it has loaded.
 */

// The model's turn, on the same clock as the assistants' routes.
export const maxDuration = 120;

const bodySchema = z.object({
  planId: idSchema,
  manual: z.boolean().optional(),
  /** Answer as a stream of `PlanSheetCheckEvent` lines, one per stage, then the result. */
  progress: z.boolean().optional(),
  /** The user's answers to the questions the last check asked: kept, then compared again. */
  answers: z
    .array(z.object({ question: z.string().trim().min(1).max(200), answer: z.string().trim().min(1).max(200) }))
    .max(4)
    .optional(),
});

export async function POST(request: Request): Promise<Response> {
  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!(await isModuleEnabled(ctx.effectiveUserId, "plans"))) {
    return NextResponse.json({ error: "This module is not enabled for your account" }, { status: 403 });
  }
  // The sheet is read with its owner's Google account: an admin looking at
  // somebody's plans does not read their spreadsheet for them.
  if (ctx.isImpersonating || !googleConfig() || !(await canUseAssistant(ctx))) {
    return NextResponse.json({ error: "Spreadsheet checks are not available" }, { status: 403 });
  }
  if (await aiLimitReached(ctx)) return aiLimitResponse();

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const context = await planOperationContext(ctx.effectiveUserId);
  const answers = parsed.data.answers ?? [];
  // Answering is something only a person watching the check does.
  const options = { manual: parsed.data.manual === true || answers.length > 0, spendUserId: ctx.realUser.id, answers };

  if (parsed.data.progress) {
    // The wizard's check is the user's to stop: closing it aborts the request,
    // and that reaches Google and the model through this signal. A page's
    // background check below is not tied to the page that started it.
    const cancel = new AbortController();
    request.signal.addEventListener("abort", () => cancel.abort(), { once: true });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: PlanSheetCheckEvent): void => {
          if (cancel.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            cancel.abort();
          }
        };
        try {
          send({
            result: await checkPlanSheet(context, parsed.data.planId, {
              ...options,
              onStage: send,
              signal: cancel.signal,
            }),
          });
        } catch (err) {
          if (!(err instanceof CheckCancelled)) {
            if (!(err instanceof Refusal)) console.error("[plan-sheet] check route failed:", err);
            send({ error: err instanceof Refusal ? err.message : "The spreadsheet could not be checked" });
          }
        }
        try {
          controller.close();
        } catch {
          // Already closed by the browser leaving.
        }
      },
      cancel() {
        cancel.abort();
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" },
    });
  }

  try {
    const result = await checkPlanSheet(context, parsed.data.planId, options);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof Refusal) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error("[plan-sheet] check route failed:", err);
    return NextResponse.json({ error: "The spreadsheet could not be checked" }, { status: 500 });
  }
}
