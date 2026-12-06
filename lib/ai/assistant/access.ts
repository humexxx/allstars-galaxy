import "server-only";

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
