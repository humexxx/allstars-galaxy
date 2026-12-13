import { NextResponse } from "next/server";

import { GoogleAccessLostError, GoogleAuthError, googlePickerConfig } from "@/lib/google/oauth";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";
import { pickerAccessToken } from "@/lib/services/plan-sheet-service";

/**
 * What Google's file picker needs to open in the user's browser: a short-lived
 * access token of their own link, the browser API key and the project number.
 * The token is scoped to files picked with the app, which is why it may leave
 * the server at all. `reconnect` tells the card the link has to be made again.
 */
export async function POST(): Promise<Response> {
  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  const picker = googlePickerConfig();
  if (ctx.isImpersonating || !picker || !(await isModuleEnabled(ctx.effectiveUserId, "plans"))) {
    return NextResponse.json({ error: "Choosing a spreadsheet is not available" }, { status: 403 });
  }
  try {
    const accessToken = await pickerAccessToken(ctx.effectiveUserId);
    return NextResponse.json({ accessToken, ...picker }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof GoogleAccessLostError) {
      return NextResponse.json({ error: err.message, reconnect: true }, { status: 409 });
    }
    if (!(err instanceof GoogleAuthError)) console.error("[google] picker token failed:", err);
    return NextResponse.json({ error: "Google could not be reached. Try again." }, { status: 502 });
  }
}
