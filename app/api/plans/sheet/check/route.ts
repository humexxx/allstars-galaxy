import { NextResponse } from "next/server";
import { z } from "zod";

import { canUseAssistant } from "@/lib/ai/assistant/access";
import { Refusal } from "@/lib/errors/refusal";
import { googleConfig } from "@/lib/google/oauth";
import { planOperationContext } from "@/lib/services/finance-plan-operations";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";
import { checkPlanSheet } from "@/lib/services/plan-sheet-service";
import { idSchema } from "@/schemas/common";

/**
 * Checks a plan's attached spreadsheet for differences. A route rather than a
 * server action because the comparison is a model call that can take a
 * minute, and a page fires it in the background after it has loaded.
 */

// The model's turn, on the same clock as the assistants' routes.
export const maxDuration = 120;

const bodySchema = z.object({ planId: idSchema, manual: z.boolean().optional() });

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

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  try {
    const result = await checkPlanSheet(await planOperationContext(ctx.effectiveUserId), parsed.data.planId, {
      manual: parsed.data.manual === true,
      spendUserId: ctx.realUser.id,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof Refusal) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error("[plan-sheet] check route failed:", err);
    return NextResponse.json({ error: "The spreadsheet could not be checked" }, { status: 500 });
  }
}
