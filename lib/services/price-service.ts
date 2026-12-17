import "server-only";

import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  appState,
  investmentMethods,
  priceAssets,
  priceQuotes,
  transactionAllocations,
  transactions,
} from "@/db/schema";
import {
  parseCronSchedule,
  planPriceRefresh,
  PRICE_REFRESH_COOLDOWN_MS,
  type PriceSchedule,
} from "@/lib/finance/price-freshness";
import vercelConfig from "@/vercel.json";
import { fetchCoinGeckoPrices } from "./price-providers/coingecko";
import { fetchMassivePrices } from "./price-providers/massive";
import type { PriceableAsset } from "./price-providers/types";

export type PriceFetchResult = {
  fetched: number;
  skipped: number;
  errors: string[];
};

/**
 * `manual` is not a provider — it is the escape hatch for anything no API
 * quotes (a private position, an illiquid instrument). A human prices those by
 * hand and the cron must never overwrite them.
 */
const MANUAL = "manual";

/**
 * Pull the current price for every automatically-priced asset — or only
 * `assetIds`, for an on-demand refresh — and append a quote row.
 *
 * Append-only on purpose: a bad fetch leaves a traceable row instead of
 * overwriting the last good price, and the margin can be replayed for any past
 * date because no history is ever destroyed.
 *
 * `massiveCalls` is what is left of the run's Massive budget when something
 * else in the same run (the backfill) already spent part of it.
 */
export async function refreshPrices(
  options: { assetIds?: string[]; massiveCalls?: number } = {}
): Promise<PriceFetchResult> {
  if (options.assetIds?.length === 0) return { fetched: 0, skipped: 0, errors: [] };
  const automatic = ne(priceAssets.source, MANUAL);
  const assets = await db
    .select()
    .from(priceAssets)
    .where(
      options.assetIds ? and(automatic, inArray(priceAssets.id, options.assetIds)) : automatic
    );

  const priceable = assets.filter(
    (a): a is typeof a & { externalId: string } => !!a.externalId
  );
  let skipped = assets.length - priceable.length;

  if (priceable.length === 0) {
    return { fetched: 0, skipped, errors: [] };
  }

  // Stalest first, by when it was last asked about, not last answered: an
  // asset no provider can price would otherwise head every run. It only
  // changes the outcome when a provider has to defer work under a rate limit,
  // but then it is what stops the same assets being starved every single run.
  const lastSeen = await latestQuoteTimes(priceable.map((a) => a.id));
  const lastTouched = (a: (typeof priceable)[number]): number =>
    Math.max(lastSeen.get(a.id) ?? 0, a.lastAttemptAt?.getTime() ?? 0);
  const ordered = [...priceable].sort((a, b) => lastTouched(a) - lastTouched(b));

  const bySource = new Map<string, PriceableAsset[]>();
  for (const a of ordered) {
    const list = bySource.get(a.source) ?? [];
    list.push({ id: a.id, symbol: a.symbol, externalId: a.externalId });
    bySource.set(a.source, list);
  }

  const errors: string[] = [];
  let fetched = 0;

  // Each provider's quotes are stored as soon as they arrive: held until the
  // last provider answered, a slow one running the function out of time lost
  // every quote already fetched.
  for (const [source, list] of bySource) {
    const result =
      source === "massive"
        ? await fetchMassivePrices(list, new Date(), options.massiveCalls)
        : source === "coingecko"
          ? await fetchCoinGeckoPrices(list)
          : { prices: new Map<string, number>(), skipped: list.length, errors: [`unknown source "${source}"`] };

    skipped += result.skipped;
    errors.push(...result.errors);

    const deferred = new Set(result.deferred);
    const asked = list.filter((a) => !deferred.has(a.id)).map((a) => a.id);
    if (asked.length > 0) {
      await db
        .update(priceAssets)
        .set({ lastAttemptAt: new Date() })
        .where(inArray(priceAssets.id, asked));
    }

    const rows = [...result.prices].map(([assetId, price]) => ({
      assetId,
      price: price.toFixed(8),
    }));
    if (rows.length > 0) {
      await db.insert(priceQuotes).values(rows);
      fetched += rows.length;
    }
  }

  return { fetched, skipped, errors };
}

/**
 * Newest quote row per asset. `DISTINCT ON` with the matching
 * `(asset_id, fetched_at desc)` index reads one row per asset; the history is
 * append-only and grows every day, so pulling it all and keeping the first row
 * in JS was a query that got slower for as long as the app ran.
 */
async function latestQuoteRows(
  assetIds: string[]
): Promise<Array<{ assetId: string; price: string; fetchedAt: Date }>> {
  if (assetIds.length === 0) return [];
  return db
    .selectDistinctOn([priceQuotes.assetId], {
      assetId: priceQuotes.assetId,
      price: priceQuotes.price,
      fetchedAt: priceQuotes.fetchedAt,
    })
    .from(priceQuotes)
    .where(inArray(priceQuotes.assetId, assetIds))
    .orderBy(priceQuotes.assetId, desc(priceQuotes.fetchedAt));
}

/** Epoch millis of the most recent quote per asset; absent when never quoted. */
async function latestQuoteTimes(assetIds: string[]): Promise<Map<string, number>> {
  const rows = await latestQuoteRows(assetIds);
  return new Map(rows.map((r) => [r.assetId, r.fetchedAt.getTime()]));
}

/** Latest quote per asset, keyed by asset id. */
export async function getLatestPrices(assetIds: string[]): Promise<Map<string, number>> {
  const rows = await latestQuoteRows(assetIds);
  return new Map(rows.map((r) => [r.assetId, parseFloat(r.price)]));
}

export type LatestQuote = { price: number; fetchedAt: Date };

/** Latest quote per asset with the time it was fetched, keyed by asset id. */
export async function getLatestQuotes(assetIds: string[]): Promise<Map<string, LatestQuote>> {
  const rows = await latestQuoteRows(assetIds);
  return new Map(
    rows.map((r) => [r.assetId, { price: parseFloat(r.price), fetchedAt: r.fetchedAt }])
  );
}

/** An asset behind somebody's book and when its newest quote was fetched. */
export type HeldQuote = {
  assetId: string;
  symbol: string;
  source: string;
  /** Null when the asset has never been quoted. */
  fetchedAt: Date | null;
};

/**
 * Every asset the contributions to `ownerUserId`'s methods bought, with its
 * newest quote time — exactly the prices the owner's page values.
 */
export async function getHeldQuotes(ownerUserId: string): Promise<HeldQuote[]> {
  const held = await getHeldAssets(ownerUserId);
  if (held.length === 0) return [];

  const lastSeen = await latestQuoteTimes(held.map((a) => a.id));
  return held.map((a) => {
    const at = lastSeen.get(a.id);
    return {
      assetId: a.id,
      symbol: a.symbol,
      source: a.source,
      fetchedAt: at === undefined ? null : new Date(at),
    };
  });
}

export type HeldAsset = Pick<PriceAsset, "id" | "symbol" | "source">;

/**
 * Every asset the contributions to `ownerUserId`'s methods bought, by ticker.
 * For a caller that already holds the latest quotes and needs no second read
 * of them.
 */
export async function getHeldAssets(ownerUserId: string): Promise<HeldAsset[]> {
  const held = await db
    .selectDistinct({ id: priceAssets.id, symbol: priceAssets.symbol, source: priceAssets.source })
    .from(transactionAllocations)
    .innerJoin(transactions, eq(transactionAllocations.transactionId, transactions.id))
    .innerJoin(investmentMethods, eq(transactions.investmentMethodId, investmentMethods.id))
    .innerJoin(priceAssets, eq(transactionAllocations.assetId, priceAssets.id))
    .where(
      and(
        eq(investmentMethods.ownerUserId, ownerUserId),
        inArray(transactions.status, ["approved", "closed"])
      )
    );
  return held.sort((a, b) => a.symbol.localeCompare(b.symbol));
}

const PRICE_CRON_PATH = "/api/cron/prices";

/**
 * When the price cron runs, read from vercel.json so the page can never
 * promise a schedule the deployment does not have. Null when the line is
 * missing or is not a plain daily/hourly schedule.
 */
export function priceCronSchedule(): PriceSchedule | null {
  const cron = vercelConfig.crons.find((c) => c.path === PRICE_CRON_PATH);
  return cron ? parseCronSchedule(cron.schedule) : null;
}

export type HeldPriceRefresh =
  | { status: "nothing-held" }
  /** Every price is the newest its source has; `newerAt` is when that changes. */
  | { status: "current"; newerAt: Date | null }
  | { status: "cooldown"; retryAt: Date }
  | ({ status: "refreshed"; requested: number } & PriceFetchResult);

const MANUAL_REFRESH_KEY = "last_manual_price_refresh";

/**
 * On-demand refresh of the prices behind `ownerUserId`'s book, through the
 * same path the cron uses.
 *
 * Asks the providers only for quotes that could come back newer — a daily
 * close fetched earlier the same UTC day would return the same number — and
 * at most once per cooldown across all users, since the Massive key's
 * 5 requests a minute are shared with the cron.
 */
export async function refreshHeldPrices(
  ownerUserId: string,
  now: Date = new Date()
): Promise<HeldPriceRefresh> {
  const held = await getHeldQuotes(ownerUserId);
  if (held.length === 0) return { status: "nothing-held" };

  const plan = planPriceRefresh(held, now);
  if (plan.stale.length === 0) return { status: "current", newerAt: plan.newerAt };

  const retryAt = await claimManualRefresh(now);
  if (retryAt) return { status: "cooldown", retryAt };

  const result = await refreshPrices({ assetIds: plan.stale });
  return { status: "refreshed", requested: plan.stale.length, ...result };
}

/**
 * Take the refresh slot, or say when it frees up. A conditional upsert, so
 * two clicks at once cannot both get through: the second waits on the first
 * row lock, then fails the condition.
 */
async function claimManualRefresh(now: Date): Promise<Date | null> {
  const cutoff = new Date(now.getTime() - PRICE_REFRESH_COOLDOWN_MS);
  const claimed = await db
    .insert(appState)
    .values({ key: MANUAL_REFRESH_KEY, value: now.toISOString(), error: null, updatedAt: now })
    .onConflictDoUpdate({
      target: appState.key,
      set: { value: now.toISOString(), updatedAt: now },
      setWhere: sql`${appState.updatedAt} IS NULL OR ${appState.updatedAt} < ${cutoff.toISOString()}::timestamptz`,
    })
    .returning({ key: appState.key });
  if (claimed.length > 0) return null;

  const row = await db.query.appState.findFirst({
    where: eq(appState.key, MANUAL_REFRESH_KEY),
    columns: { updatedAt: true },
  });
  return new Date((row?.updatedAt ?? now).getTime() + PRICE_REFRESH_COOLDOWN_MS);
}

export type PriceAsset = typeof priceAssets.$inferSelect;

/** Every asset that can back a holding, ordered by ticker. */
export async function listPriceAssets(): Promise<PriceAsset[]> {
  return db.select().from(priceAssets).orderBy(priceAssets.symbol);
}

export async function getPriceAsset(assetId: string): Promise<PriceAsset | null> {
  const [row] = await db.select().from(priceAssets).where(eq(priceAssets.id, assetId)).limit(1);
  return row ?? null;
}

export async function getPriceAssetBySymbol(symbol: string): Promise<PriceAsset | null> {
  const [row] = await db
    .select()
    .from(priceAssets)
    .where(eq(priceAssets.symbol, symbol))
    .limit(1);
  return row ?? null;
}

/** Add an asset to the shared catalogue. */
export async function createPriceAsset(data: {
  symbol: string;
  name: string;
  source: PriceAsset["source"];
  externalId: string | null;
}): Promise<{ id: string }> {
  const [created] = await db
    .insert(priceAssets)
    .values(data)
    .returning({ id: priceAssets.id });
  return created;
}

/**
 * Price an asset by hand. An ordinary quote row, so a manual price and a
 * fetched one are the same kind of fact and the margin reads them identically.
 */
export async function insertManualQuote(assetId: string, price: number): Promise<void> {
  await db.insert(priceQuotes).values({ assetId, price: price.toFixed(8) });
}

