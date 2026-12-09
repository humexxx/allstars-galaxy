import { timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { exchangeGoogleCode, GoogleAuthError, sheetScope } from "@/lib/google/oauth";
import { GOOGLE_STATE_COOKIE, safeReturnTo, withResult } from "@/lib/google/oauth-state";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { saveGoogleConnection } from "@/lib/services/plan-sheet-service";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Google sends the browser back here. The `state` must be the one this
 * browser was sent out with — otherwise somebody else's consent could be
 * attached to this account — and the grant must include the files scope,
 * which the consent screen lets the user untick.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const jar = await cookies();
  const raw = jar.get(GOOGLE_STATE_COOKIE)?.value;
  let expected: { state?: string; returnTo?: string } = {};
  try {
    expected = raw ? (JSON.parse(raw) as typeof expected) : {};
  } catch {
    expected = {};
  }
  const returnTo = safeReturnTo(expected.returnTo ?? null);
  const back = (result: string): Response => {
    const response = NextResponse.redirect(new URL(withResult(returnTo, result), url.origin));
    response.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/google" });
    return response;
  };

  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.redirect(new URL("/login", url.origin));
  if (ctx.isImpersonating) return back("refused");

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!expected.state || !state || !sameState(state, expected.state)) return back("failed");
  if (url.searchParams.get("error") || !code) return back("denied");

  try {
    const grant = await exchangeGoogleCode(url.origin, code);
    if (!grant.scopes.includes(sheetScope())) return back("scope");
    await saveGoogleConnection(ctx.effectiveUserId, grant);
    return back("connected");
  } catch (err) {
    if (!(err instanceof GoogleAuthError)) console.error("[google] callback failed:", err);
    return back("failed");
  }
}
