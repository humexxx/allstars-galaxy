import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * The app's own Google sign-in, for one thing: reading a spreadsheet the user
 * attached to a plan. Separate from the Supabase login — an account that signs
 * in with a password can still link Google here.
 *
 * With Google's file picker set up (`GOOGLE_PICKER_API_KEY`) it asks for
 * `drive.file`: only the files the user picks with the app, which Google does
 * not class as sensitive. Without it the user pastes a link, and reading a
 * sheet named by its link needs `spreadsheets.readonly` — every sheet.
 */
export const PICKED_FILES_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const ALL_SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

/** Google's picker needs a browser API key and the Cloud project's number. */
export function googlePickerConfig(): { apiKey: string; appId: string } | null {
  const apiKey = process.env.GOOGLE_PICKER_API_KEY;
  const config = googleConfig();
  if (!apiKey || !config) return null;
  // A client id is "<project number>-<random>.apps.googleusercontent.com".
  const appId = config.clientId.split("-")[0];
  return /^\d+$/.test(appId) ? { apiKey, appId } : null;
}

/** The scope a link must carry to read a plan's sheet. */
export function sheetScope(): string {
  return googlePickerConfig() ? PICKED_FILES_SCOPE : ALL_SHEETS_SCOPE;
}

export const GOOGLE_CALLBACK_PATH = "/api/google/callback";

type GoogleConfig = { clientId: string; clientSecret: string };

/** Read per request, never at import: the CI build has no secrets. */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export class GoogleAuthError extends Error {}

/** The stored link no longer works: revoked at Google, expired, or sealed under an old secret. */
export class GoogleAccessLostError extends GoogleAuthError {}

function requireConfig(): GoogleConfig {
  const config = googleConfig();
  if (!config) throw new GoogleAuthError("Google sign-in is not set up on this server");
  return config;
}

/** Where the browser goes to grant access. `state` comes back on the callback. */
export function googleAuthUrl(origin: string, state: string): string {
  const { clientId } = requireConfig();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`,
    response_type: "code",
    scope: ["openid", "email", sheetScope()].join(" "),
    // A refresh token, every time: without `consent` Google hands one out
    // only on the first grant, and a re-link would come back without it.
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

async function tokenRequest(params: Record<string, string>): Promise<Record<string, unknown>> {
  const { clientId, clientSecret } = requireConfig();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    // `invalid_grant`: the user revoked access, or the token expired.
    if (body.error === "invalid_grant") {
      throw new GoogleAccessLostError("Google no longer allows access. Connect your Google account again.");
    }
    throw new GoogleAuthError("Google refused the sign-in");
  }
  return body;
}

/** Trades the callback's code for a refresh token and the account's email. */
export async function exchangeGoogleCode(
  origin: string,
  code: string
): Promise<{ refreshToken: string; email: string | null; scopes: string[] }> {
  const body = await tokenRequest({
    code,
    grant_type: "authorization_code",
    redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`,
  });
  if (typeof body.refresh_token !== "string") throw new GoogleAuthError("Google sent no refresh token");
  return {
    refreshToken: body.refresh_token,
    email: emailOf(body.id_token),
    scopes: typeof body.scope === "string" ? body.scope.split(" ") : [],
  };
}

/** A short-lived access token for the Sheets API. */
export async function googleAccessToken(refreshToken: string): Promise<string> {
  const body = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
  if (typeof body.access_token !== "string") throw new GoogleAuthError("Google sent no access token");
  return body.access_token;
}

/** The scopes an access token carries, as Google reports them. */
export async function accessTokenScopes(accessToken: string): Promise<string[]> {
  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
    { cache: "no-store", signal: AbortSignal.timeout(10_000) }
  );
  const body = (await response.json().catch(() => ({}))) as { scope?: unknown };
  return response.ok && typeof body.scope === "string" ? body.scope.split(" ") : [];
}

/** Best effort: the link is removed here whatever Google answers. */
export async function revokeGoogleToken(refreshToken: string): Promise<void> {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

/**
 * The email inside an ID token. Not verified: it came straight from Google's
 * token endpoint over TLS, and it is only shown back to the user.
 */
function emailOf(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")) as {
      email?: unknown;
    };
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

// ---------- the refresh token at rest ----------

/**
 * A refresh token reads the user's spreadsheets for as long as it lives, so
 * the column holds it encrypted (AES-256-GCM). The key is derived from the
 * client secret: a token is useless without that secret anyway, so rotating
 * it invalidates both together.
 */
function tokenKey(): Buffer {
  return createHash("sha256").update(`google-refresh-token:${requireConfig().clientSecret}`).digest();
}

export function sealToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const sealed = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString("base64url")).join(".");
}

export function openToken(sealed: string): string {
  const [iv, tag, body] = sealed.split(".").map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !body) throw new GoogleAccessLostError("Connect your Google account again.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", tokenKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    throw new GoogleAccessLostError("Connect your Google account again.");
  }
}
