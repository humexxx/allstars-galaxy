import "server-only";

import { unstable_cache } from "next/cache";

/**
 * Ceiling for one call to a third-party API.
 *
 * The `unstable_cache` wrappers around the sports and market feeds protect the
 * steady state, but on a cache miss a provider that never answers would hold
 * the render for the platform's whole function timeout. Every outbound fetch
 * carries this signal so a hung upstream degrades to the mock/empty fallback
 * the caller already has instead of a blank page. Well under the 10s
 * serverless budget, with room for the fallback to run.
 */
export const UPSTREAM_TIMEOUT_MS = 8_000;

/**
 * Who is asking, for the providers that turn away an anonymous client.
 * Jolpica's Cloudflare answers Node's bare fetch with a 403 (seen December
 * 2026) and the same request with any User-Agent with a 200.
 */
export const USER_AGENT = "AllstarsGalaxy/1.0 (personal sports dashboard)";

export function upstreamSignal(): AbortSignal {
  return AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
}

/** A settled read's value, or null when it failed: for the reads a feed can do without. */
export function settledOrNull<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

/**
 * A cached provider read that keeps its last good answer through a failed
 * refresh, and only falls back when there has never been one.
 *
 * `unstable_cache` serves a stale entry while it refreshes in the background,
 * and when that refresh throws it keeps the stale entry. Catching inside the
 * cached function threw that away: a single 429 returned the mock, and the
 * mock was then cached for the full revalidate window as if it were the data.
 * So `fetchLive` must throw on failure, and the fallback is applied out here,
 * where it is never stored.
 */
export function cachedFeed<Args extends unknown[], T>(
  label: string,
  fetchLive: (...args: Args) => Promise<T>,
  fallback: (...args: Args) => T,
  keyParts: string[],
  options: { revalidate: number; tags?: string[] }
): (...args: Args) => Promise<T> {
  const cached = unstable_cache(fetchLive, keyParts, options);
  return async (...args: Args): Promise<T> => {
    try {
      return await cached(...args);
    } catch (error) {
      console.warn(`${label} unavailable, using fallback:`, error);
      return fallback(...args);
    }
  };
}

/**
 * Hands out at most `limit` starts in any `windowMs`, queueing the rest.
 *
 * Jolpica allows bursts of about four requests a second and a cold read makes
 * nine, which used to go out at once: the calls past the fourth could come
 * back 429, and a podium went missing. OpenF1 allows about three.
 */
export function rateLimiter(limit: number, windowMs: number): () => Promise<void> {
  const starts: number[] = [];
  return async function slot(): Promise<void> {
    for (;;) {
      const now = Date.now();
      while (starts.length > 0 && now - starts[0] >= windowMs) starts.shift();
      if (starts.length < limit) {
        starts.push(now);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, windowMs - (now - starts[0])));
    }
  };
}
