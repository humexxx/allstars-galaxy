import "server-only";

/** Holds the sign-in's `state` and where to land afterwards, for ten minutes. */
export const GOOGLE_STATE_COOKIE = "google_oauth";

/** Only a path inside the portal: the value comes from the query string. */
export function safeReturnTo(value: string | null): string {
  const inPortal = value !== null && /^\/portal(\/[\w\-./?=&%]*)?$/.test(value) && !value.includes("..");
  return inPortal ? value : "/portal/finance/plans";
}

export function withResult(returnTo: string, result: string): string {
  return `${returnTo}${returnTo.includes("?") ? "&" : "?"}google=${result}`;
}
