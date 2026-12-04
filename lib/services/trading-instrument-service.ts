import "server-only";

import { unstable_cache } from "next/cache";

import { findMassiveTickers } from "@/lib/services/price-providers/massive";
import { listPriceAssets } from "@/lib/services/price-service";
import { upstreamSignal } from "@/lib/services/upstream";
import { instrumentSymbol, rankInstruments, typedSymbol } from "@/lib/trading/instruments";
import type { TradingInstrument } from "@/types/trading";

/** How many market matches the form lists. */
const SHOWN = 8;
/** Kept past `SHOWN`, so dropping the ones already linked still leaves a full list. */
const KEPT = 16;
/** A day: which tickers exist barely moves, and each read spends the provider's quota. */
const REVALIDATE_SECONDS = 24 * 60 * 60;

/** Shorter than this matches half the market and is not worth a provider call. */
const MIN_QUERY_LENGTH = 2;

/**
 * Massive allows five requests a minute per key, and the price cron draws on
 * the same five. A search may take three of them; the rest stay with the cron.
 */
const BUDGET = 3;
const WINDOW_MS = 60_000;
const asked = { since: 0, count: 0 };

function mayAsk(now: number = Date.now()): boolean {
  if (now - asked.since >= WINDOW_MS) {
    asked.since = now;
    asked.count = 0;
  }
  if (asked.count >= BUDGET) return false;
  asked.count += 1;
  return true;
}

type RankedInstrument = TradingInstrument & { ticker: string };

/**
 * The provider's best matches for a query. Throws when the provider cannot
 * answer — no key, a refusal, a timeout, a spent minute — so a failure is
 * never cached.
 */
async function searchProvider(query: string): Promise<RankedInstrument[]> {
  if (!process.env.MASSIVE_API_KEY) throw new Error("MASSIVE_API_KEY is not set");
  if (!mayAsk()) throw new Error("instrument search minute spent");
  // One deadline for both reads: two of their own would let a search take twice the budget.
  const signal = upstreamSignal();
  const found = await findMassiveTickers({ search: query }, signal);
  if (!found) throw new Error("MASSIVE_API_KEY is not set");
  const typed = typedSymbol(query);
  let tickers = found.tickers;
  // A broad word ("MS", "US") matches more than one page, and the page is in
  // ticker order: the ticker that IS the word may be past its end.
  if (
    found.more &&
    typed !== "" &&
    !tickers.some((t) => instrumentSymbol(t.ticker) === typed) &&
    mayAsk()
  ) {
    const exact = await findMassiveTickers({ ticker: typed }, signal).catch(() => null);
    tickers = [...(exact?.tickers ?? []), ...tickers];
  }
  return rankInstruments(query, tickers, KEPT);
}

const cachedSearch = unstable_cache(searchProvider, ["trading-instrument-search"], {
  revalidate: REVALIDATE_SECONDS,
});

/** The assets already linked for pricing, as instruments. */
export async function getLinkedInstruments(): Promise<TradingInstrument[]> {
  const assets = await listPriceAssets();
  return assets.map((a) => ({ symbol: a.symbol.toUpperCase(), name: a.name, market: null }));
}

/**
 * Market instruments matching a query, best first, without the ones already
 * linked (the form lists those itself, under the symbol they are linked by).
 * Null when the search is unavailable — the form then takes a typed symbol.
 */
export async function searchInstruments(query: string): Promise<TradingInstrument[] | null> {
  const term = query.trim().toLowerCase();
  if (term.length < MIN_QUERY_LENGTH) return [];
  let ranked: RankedInstrument[];
  try {
    ranked = await cachedSearch(term);
  } catch (error) {
    console.warn("instrument search unavailable:", error instanceof Error ? error.message : error);
    return null;
  }
  const assets = await listPriceAssets();
  const linkedTickers = new Set(assets.map((a) => a.externalId).filter(Boolean));
  const linkedSymbols = new Set(assets.map((a) => a.symbol.toUpperCase()));
  return ranked
    .filter((r) => !linkedTickers.has(r.ticker) && !linkedSymbols.has(r.symbol))
    .slice(0, SHOWN)
    .map(({ symbol, name, market }) => ({ symbol, name, market }));
}

/** The request budget, exported for its tests. */
export const __testing = { asked, BUDGET };
