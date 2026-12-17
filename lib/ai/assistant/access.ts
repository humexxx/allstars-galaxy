import "server-only";

import { DAILY_AI_LIMIT_USD } from "@/lib/ai/models";
import { getAiSpendSince } from "@/lib/services/ai-service";
import type { EffectiveContext } from "@/lib/services/impersonation";
import { getEnabledFeatures } from "@/lib/services/module-access-service";

/**
 * Who gets the app's assistants: admins, and the accounts an admin granted
 * the `ai` feature, on a server with an API key.
 *
 * Off unless granted because every message spends the owner's API credit,
 * and any signed-in account could otherwise spend it. Judged on the REAL
 * user: an admin keeps the assistant while impersonating, whatever the
 * impersonated account was granted. The key is read per request — never at
 * import, which the CI build (no secrets) would trip over.
 */
export async function canUseAssistant(ctx: Pick<EffectiveContext, "realRole" | "realUser">): Promise<boolean> {
  if (!process.env.ANTHROPIC_API_KEY) return false;
  if (ctx.realRole === "admin") return true;
  return (await getEnabledFeatures(ctx.realUser.id)).includes("ai");
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether the account has spent its 24 hours' worth (`DAILY_AI_LIMIT_USD`).
 * Asked before a request that calls the model, against what is already
 * booked: requests running at that moment are not counted, so the ceiling
 * stops a run of requests, not a burst sent at once.
 */
export async function aiLimitReached(
  ctx: Pick<EffectiveContext, "realRole" | "realUser">,
  now: Date = new Date()
): Promise<boolean> {
  if (ctx.realRole === "admin") return false;
  const spent = await getAiSpendSince(ctx.realUser.id, new Date(now.getTime() - DAY_MS));
  return spent >= DAILY_AI_LIMIT_USD;
}

/** The answer to a request from an account at its ceiling. */
export function aiLimitResponse(): Response {
  return Response.json(
    { error: "You have reached today's AI limit. It frees up over the next 24 hours." },
    { status: 429 }
  );
}
