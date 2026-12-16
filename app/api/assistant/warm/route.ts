import { NextResponse } from "next/server";
import { z } from "zod";

import { aiLimitReached, aiLimitResponse, canUseAssistant } from "@/lib/ai/assistant/access";
import { assistantClient, warmAssistant } from "@/lib/ai/assistant/converse";
import { ASSISTANT_KINDS, ASSISTANT_PREFIX } from "@/lib/ai/assistant/warm";
import { claimWarmUp, releaseWarmUp } from "@/lib/ai/assistant/warm-claim";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";

const bodySchema = z.object({ assistant: z.enum(ASSISTANT_KINDS) });

/**
 * A chat window just opened: write the cache for that assistant's tools and
 * system prompt now, so the first message does not wait for it. Nothing is
 * asked of the model, and the answer carries nothing the page needs.
 */
export async function POST(request: Request): Promise<Response> {
  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const kind = parsed.data.assistant;
  const prefix = ASSISTANT_PREFIX[kind];
  if (!(await isModuleEnabled(ctx.effectiveUserId, prefix.module)) || !(await canUseAssistant(ctx))) {
    return NextResponse.json({ error: "The assistant is not available" }, { status: 403 });
  }
  if (await aiLimitReached(ctx)) return aiLimitResponse();

  const settings = await getAiSettings();
  const model = featureModel(settings, `${kind}-assistant`);
  // Effort is part of what is cached: another effort is another entry.
  const effort = featureEffort(settings, `${kind}-assistant`);
  const key = `${model.id}:${effort}`;
  if (!claimWarmUp(kind, key, Date.now())) return new NextResponse(null, { status: 204 });
  try {
    const usage = await warmAssistant({
      client: assistantClient(),
      model,
      system: prefix.system,
      tools: prefix.tools(model),
      effort,
    });
    await recordAiUsage({ userId: ctx.realUser.id, feature: `${kind}-assistant`, model: model.id, usage });
  } catch (err) {
    releaseWarmUp(kind, key);
    console.warn(`[${kind}-assistant] warm-up failed:`, err);
  }
  return new NextResponse(null, { status: 204 });
}
