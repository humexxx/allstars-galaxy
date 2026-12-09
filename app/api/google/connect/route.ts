import { randomBytes } from "node:crypto";

import { NextResponse } from "next/server";

import { googleAuthUrl, googleConfig } from "@/lib/google/oauth";
import { GOOGLE_STATE_COOKIE, safeReturnTo, withResult } from "@/lib/google/oauth-state";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";

/**
 * Starts linking a Google account: sends the browser to Google's consent
 * screen and remembers, in a short-lived cookie, the `state` to expect back
 * and the page to return to. A route because it redirects off-site.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
  const back = (result: string): Response => NextResponse.redirect(new URL(withResult(returnTo, result), url.origin));

  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", url.origin));
  // An account is linked by its owner, never on their behalf.
  if (ctx.isImpersonating) return back("refused");
  if (!(await isModuleEnabled(ctx.effectiveUserId, "plans"))) return back("refused");
  if (!googleConfig()) return back("unavailable");

  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(googleAuthUrl(url.origin, state));
  response.cookies.set(GOOGLE_STATE_COOKIE, JSON.stringify({ state, returnTo }), {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    path: "/api/google",
    maxAge: 600,
  });
  return response;
}
