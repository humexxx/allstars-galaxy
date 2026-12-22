/**
 * When a JWT stops being accepted, from its own `exp` claim, in epoch
 * milliseconds; null when it is not a JWT or carries no expiry. Read only to
 * know when to renew a token the provider issued, never to trust it.
 */
export function tokenExpiresAt(token: string): number | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const exp = claims && typeof claims === "object" ? (claims as { exp?: unknown }).exp : undefined;
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}
