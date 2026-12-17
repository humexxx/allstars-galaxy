const SOURCE = "https://open.er-api.com/v6/latest";

/**
 * What one unit of `from` is worth in `to` today, or null when the source
 * cannot say. A suggestion for a form, never a figure the split relies on:
 * the rate that counts is the one the user saves, which is what their bank
 * actually charged.
 */
export async function lookUpExchangeRate(from: string, to: string): Promise<number | null> {
  if (from === to) return 1;
  try {
    const res = await fetch(`${SOURCE}/${encodeURIComponent(from)}`, {
      next: { revalidate: 43_200 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null || !("rates" in body)) return null;
    const rates = (body as { rates: unknown }).rates;
    if (typeof rates !== "object" || rates === null) return null;
    const rate = (rates as Record<string, unknown>)[to];
    return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}
