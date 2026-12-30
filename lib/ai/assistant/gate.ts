import "server-only";

import type { AppModule } from "@/lib/access/modules";
import { getEffectiveContext, type EffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";

import { aiLimitReached, aiLimitResponse, canUseAssistant } from "./access";

export type AssistantGate = { ok: false; response: Response } | { ok: true; ctx: EffectiveContext };

/**
 * The one gate of every assistant route: signed in (401), the module on for
 * the effective user (403), the assistant granted to the real one (403), and
 * the day's AI spend under its ceiling (429). `name` is how the 403 calls the
 * assistant. A read that fails rejects the request, it never lets it in.
 */
export async function openAssistant(module: AppModule, name: string): Promise<AssistantGate> {
  const ctx = await getEffectiveContext();
  if (!ctx) return { ok: false, response: signInAgain() };
  const refused = await refuseAssistant(ctx, module, name);
  return refused ? { ok: false, response: refused } : { ok: true, ctx };
}

/** The gate past the sign-in, for a route that must read its body to know the module. */
export async function refuseAssistant(
  ctx: EffectiveContext,
  module: AppModule,
  name: string
): Promise<Response | null> {
  const [moduleOn, allowed, limitReached] = await Promise.all([
    isModuleEnabled(ctx.effectiveUserId, module),
    canUseAssistant(ctx),
    aiLimitReached(ctx),
  ]);
  if (!moduleOn) {
    return Response.json({ error: "This module is not enabled for your account" }, { status: 403 });
  }
  if (!allowed) return Response.json({ error: `The ${name} is not available` }, { status: 403 });
  return limitReached ? aiLimitResponse() : null;
}

/** The answer to a request with no session. */
export function signInAgain(): Response {
  return Response.json({ error: "Sign in again" }, { status: 401 });
}
