import "server-only";

import { cache } from "react";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import {
  investmentMethods,
  methodAllocations,
  portfolios,
  priceAssets,
  priceQuotes,
  transactionAllocations,
  transactions,
  users,
} from "@/db/schema";

import {
  computeMethodMargin,
  splitLiability,
  totalMargin,
  type MarginHolding,
} from "@/lib/finance/margin";
import { netPositions } from "@/lib/finance/allocation";
import {
  buildMarginHistory,
  withdrawnLiability,
  type MarginPoint,
} from "@/lib/finance/margin-history";
import type {
  InvestorBreakdown,
  ManagedAssets,
  ManagedOverview,
  MarginHistoryInput,
  MarginOverview,
} from "@/types/margin";
import { getDerivedHoldings, type DerivedHoldingRow } from "./allocation-service";
import { getMethodInvestors } from "./portfolio-service";
import type { HeldQuote, LatestQuote } from "./price-service";

export type {
  InvestorBreakdown,
  ManagedOverview,
  MarginHistoryInput,
  MarginOverview,
} from "@/types/margin";

/** What one transaction bought of one asset, with that asset's newest price. */
export type PricedAllocation = {
  symbol: string;
  /** Units, negative for a withdrawal. */
  quantity: number;
  /** Cash routed to the asset, signed like the units. */
  invested: number;
  priceAtPurchase: number;
  /** Null when the asset has never been quoted. */
  price: number | null;
};

/**
 * The overview, plus what the same rows also answer on the server: these never
 * travel to the browser as they are.
 */
export type ManagedBook = ManagedOverview & {
  /** The assets behind the book, by ticker, each with its newest quote's time. */
  heldQuotes: HeldQuote[];
  /** Only transactions in the owner's methods are in it. */
  allocationsByTransaction: Map<string, PricedAllocation[]>;
  /** Each owned method's promised and expected monthly return, in percent. */
  rates: { methodId: string; promised: number; expected: number | null }[];
};

/**
 * Everything the Managed tab needs, in one round trip.
 *
 * Every statement names the owner itself instead of waiting for the ids of
 * their methods, so all six leave together and the maths runs in memory.
 * Against a remote pooler where opening a connection costs ~850ms and each
 * query ~86ms, each stage saved is latency the page no longer has. Latest AND
 * monthly prices come from a single pass over the quotes.
 */
export async function getManagedOverview(ownerUserId: string): Promise<ManagedBook> {
  const [owned, methodInvestors, allocRows, txRows, policyRows, { latest, monthly }] =
    await Promise.all([
      db
        .select({
          id: investmentMethods.id,
          name: investmentMethods.name,
          monthlyRoi: investmentMethods.monthlyRoi,
          expectedMonthlyRoi: investmentMethods.expectedMonthlyRoi,
        })
        .from(investmentMethods)
        .where(eq(investmentMethods.ownerUserId, ownerUserId)),
      getMethodInvestors(ownerUserId),
      getDerivedHoldings(ownerUserId),
      // Every settled movement: buys (a buy drained by withdrawals flips to
      // "closed" but its cash was real) AND the withdrawals themselves — leaving
      // those out drew the balance before a withdrawal as if the withdrawn money
      // had never been owed, and kept the units it sold in the investor's
      // position.
      db
        .select({
          txId: transactions.id,
          methodId: transactions.investmentMethodId,
          type: transactions.type,
          date: transactions.date,
          total: transactions.total,
          initialValue: transactions.initialValue,
          currentValue: transactions.currentValue,
          sourceTransactionId: transactions.sourceTransactionId,
          investorId: portfolios.userId,
          fullName: users.fullName,
          email: users.email,
        })
        .from(transactions)
        .innerJoin(investmentMethods, eq(transactions.investmentMethodId, investmentMethods.id))
        .innerJoin(portfolios, eq(transactions.portfolioId, portfolios.id))
        .innerJoin(users, eq(portfolios.userId, users.id))
        .where(
          and(
            eq(investmentMethods.ownerUserId, ownerUserId),
            inArray(transactions.status, ["approved", "closed"])
          )
        ),
      db
        .select({
          methodId: methodAllocations.methodId,
          assetId: methodAllocations.assetId,
          percent: methodAllocations.percent,
          symbol: priceAssets.symbol,
        })
        .from(methodAllocations)
        .innerJoin(investmentMethods, eq(methodAllocations.methodId, investmentMethods.id))
        .innerJoin(priceAssets, eq(methodAllocations.assetId, priceAssets.id))
        .where(eq(investmentMethods.ownerUserId, ownerUserId)),
      loadQuotes(ownerUserId),
    ]);

  if (owned.length === 0) {
    return {
      overview: { methods: [], totals: totalMargin([]), unconfigured: true, unpriced: 0 },
      history: [],
      investors: [],
      allocations: [],
      historyInput: {
        contributions: [],
        liabilities: [],
        cashFlows: [],
        prices: [],
        today: new Date().toISOString().slice(0, 7),
        investors: [],
        methods: [],
      },
      heldQuotes: [],
      allocationsByTransaction: new Map(),
      rates: [],
    };
  }

  const roiByMethod = new Map(owned.map((m) => [m.id, parseFloat(m.monthlyRoi) / 100]));
  const prices = new Map([...latest].map(([assetId, quote]) => [assetId, quote.price]));
  const today = new Date().toISOString().slice(0, 7);

  const historyInput = buildHistoryInput({
    owned,
    txRows,
    allocRows,
    roiByMethod,
    monthly,
    ownerUserId,
    today,
  });

  const priced = new Set(allocRows.map((r) => r.transactionId));

  return {
    overview: {
      ...buildOverview(methodInvestors, allocRows, prices, ownerUserId),
      unpriced: txRows.filter((t) => !priced.has(t.txId)).length,
    },
    // The headline and the chart derive from the SAME rows, so the cards above
    // the chart can never disagree with its last point.
    history: buildMarginHistory({
      contributions: historyInput.contributions,
      liabilities: historyInput.liabilities,
      cashFlows: historyInput.cashFlows,
      prices: monthly,
      today,
    }),
    historyInput,
    investors: buildInvestors(txRows, allocRows, prices, ownerUserId),
    allocations: owned.map((m) => ({
      methodId: m.id,
      allocations: policyRows
        .filter((p) => p.methodId === m.id)
        .map((p) => ({
          assetId: p.assetId,
          symbol: p.symbol,
          percent: parseFloat(p.percent),
        })),
    })),
    heldQuotes: heldQuotesOf(allocRows, latest),
    allocationsByTransaction: allocationsByTransaction(allocRows, prices),
    rates: owned.map((m) => ({
      methodId: m.id,
      promised: parseFloat(m.monthlyRoi),
      expected: m.expectedMonthlyRoi == null ? null : parseFloat(m.expectedMonthlyRoi),
    })),
  };
}

/** `getManagedOverview`, once per request: the plan reads its value and its history. */
const managedOverview = cache(getManagedOverview);

/**
 * The managed book month by month (positions, what was owed, the margin), for
 * the finance plan's past. Request-cached.
 */
export const getManagedMarginHistory = cache(async function getManagedMarginHistory(
  ownerUserId: string
): Promise<MarginPoint[]> {
  return (await managedOverview(ownerUserId)).history;
});

/**
 * The assets the owner runs for other people, for the finance plan. Request-
 * cached: every plan projected in one request asks for it.
 */
export const getManagedAssets = cache(async function getManagedAssets(
  ownerUserId: string
): Promise<ManagedAssets> {
  const managed = await managedOverview(ownerUserId);
  return {
    ...summarizeManagedAssets(managed.investors, managed.history),
    expectedMonthlyRate: expectedManagedRate(
      managed.overview.methods,
      new Map(managed.rates.map((m) => [m.methodId, m.expected]))
    ),
    promisedMonthlyRate: expectedManagedRate(
      managed.overview.methods,
      new Map(managed.rates.map((m) => [m.methodId, m.promised]))
    ),
  };
});

/**
 * The monthly return (decimal) the owner expects across the assets their
 * methods' capital bought: each method's `expected_monthly_roi`, weighted by
 * what its holdings are worth today. A method with no expectation counts as
 * held flat, as every method did before there was one.
 */
export function expectedManagedRate(
  methods: readonly { methodId: string; assets: number }[],
  expectedPercentByMethod: ReadonlyMap<string, number | null>
): number {
  let weighted = 0;
  let total = 0;
  for (const m of methods) {
    if (m.assets <= 0) continue;
    weighted += m.assets * ((expectedPercentByMethod.get(m.methodId) ?? 0) / 100);
    total += m.assets;
  }
  return total > 0 ? weighted / total : 0;
}

/** Pure half of `getManagedAssets`; the percentages match the owner's Margin card. */
export function summarizeManagedAssets(
  investors: InvestorBreakdown[],
  history: MarginPoint[]
): ManagedAssets {
  const value = investors
    .filter((i) => !i.isOwn)
    .reduce((sum, i) => sum + i.positionValue, 0);
  const last = history.at(-1);
  const prev = history.at(-2);
  const owed = last?.liability ?? 0;
  return {
    value,
    owed,
    monthMarginPercent:
      last && prev && owed > 0 ? ((last.margin - prev.margin) / owed) * 100 : null,
    allTimeMarginPercent: last && owed > 0 ? (last.margin / owed) * 100 : null,
  };
}

const monthOf = (d: Date | string): string => new Date(d).toISOString().slice(0, 7);
const displayName = (t: { fullName: string | null; email: string | null }): string =>
  t.fullName || t.email?.split("@")[0] || "Unknown";

/**
 * The raw, filterable rows behind the margin series.
 *
 * Liabilities are what each promise was worth month by month; a withdrawal
 * adds an entry that restores the money it took out for the months before it
 * left. Cash flows come from the transactions — priced or not — so
 * "Contributed" is the money that actually came in, not only the part that has
 * been allocated to assets yet.
 */
export function buildHistoryInput(input: {
  owned: { id: string; name: string }[];
  txRows: TxRow[];
  allocRows: AllocRow[];
  roiByMethod: Map<string, number>;
  monthly: Map<string, number>;
  ownerUserId: string;
  today: string;
}): MarginHistoryInput {
  const { owned, txRows, allocRows, roiByMethod, monthly, ownerUserId, today } = input;
  const investorByTx = new Map(txRows.map((t) => [t.txId, t.investorId]));
  const buyMonth = new Map(
    txRows.filter((t) => t.type === "buy").map((t) => [t.txId, monthOf(t.date)])
  );

  const liabilities: MarginHistoryInput["liabilities"] = [];
  const cashFlows: MarginHistoryInput["cashFlows"] = [];
  for (const t of txRows) {
    const roi = roiByMethod.get(t.methodId) ?? 0;
    const isOwn = t.investorId === ownerUserId;
    const tag = { investorId: t.investorId, methodId: t.methodId };
    if (t.type === "buy") {
      liabilities.push({
        month: monthOf(t.date),
        currentValue: parseFloat(t.currentValue ?? "0"),
        monthlyRoi: roi,
        isOwn,
        ...tag,
      });
      cashFlows.push({
        month: monthOf(t.date),
        amount: parseFloat(t.initialValue ?? t.total),
        ...tag,
      });
    } else {
      const amount = parseFloat(t.total);
      const withdrawalMonth = monthOf(t.date);
      liabilities.push({
        ...withdrawnLiability({
          amount,
          monthlyRoi: roi,
          sourceMonth:
            (t.sourceTransactionId && buyMonth.get(t.sourceTransactionId)) || withdrawalMonth,
          withdrawalMonth,
          today,
          isOwn,
        }),
        ...tag,
      });
      cashFlows.push({ month: withdrawalMonth, amount: -amount, ...tag });
    }
  }

  return {
    contributions: allocRows.map((r) => ({
      month: monthOf(r.pricedOn),
      assetId: r.assetId,
      quantity: parseFloat(r.quantity),
      amount: parseFloat(r.amount),
      investorId: investorByTx.get(r.transactionId) ?? "",
      methodId: r.methodId,
    })),
    liabilities,
    cashFlows,
    prices: [...monthly],
    today,
    investors: [
      ...new Map(
        txRows.map((t) => [
          t.investorId,
          { id: t.investorId, name: displayName(t), isOwn: t.investorId === ownerUserId },
        ])
      ).values(),
    ],
    methods: owned.map((m) => ({ id: m.id, name: m.name })),
  };
}

/** The assets the owner's settled contributions bought, named in the statement. */
function heldBy(ownerUserId: string): SQL {
  return sql`${priceQuotes.assetId} in (select ${transactionAllocations.assetId} from ${transactionAllocations} inner join ${transactions} on ${transactions.id} = ${transactionAllocations.transactionId} inner join ${investmentMethods} on ${investmentMethods.id} = ${transactions.investmentMethodId} where ${investmentMethods.ownerUserId} = ${ownerUserId} and ${inArray(transactions.status, ["approved", "closed"])})`;
}

/**
 * Latest and month-end prices of the assets behind the owner's book: the last
 * quote of each asset's each month, and nothing else. The table gains a row
 * per asset on every refresh, and reading all of them to keep one a month was
 * the cost of every page that shows managed money.
 */
async function loadQuotes(
  ownerUserId: string
): Promise<{ latest: Map<string, LatestQuote>; monthly: Map<string, number> }> {
  const latest = new Map<string, LatestQuote>();
  const monthly = new Map<string, number>();

  const month = sql<string>`to_char(${priceQuotes.fetchedAt} at time zone 'UTC', 'YYYY-MM')`;
  const closes = await db
    .selectDistinctOn([priceQuotes.assetId, month], {
      assetId: priceQuotes.assetId,
      month,
      price: priceQuotes.price,
      fetchedAt: priceQuotes.fetchedAt,
    })
    .from(priceQuotes)
    .where(heldBy(ownerUserId))
    .orderBy(priceQuotes.assetId, month, desc(priceQuotes.fetchedAt));

  // Months ascend within an asset: its last row is its newest price.
  for (const q of closes) {
    const price = parseFloat(q.price);
    latest.set(q.assetId, { price, fetchedAt: q.fetchedAt });
    monthly.set(`${q.assetId}|${q.month}`, price);
  }
  return { latest, monthly };
}

/** Every asset in the rows once, by ticker, with when it was last quoted. */
export function heldQuotesOf(
  allocRows: readonly AllocRow[],
  latest: ReadonlyMap<string, LatestQuote>
): HeldQuote[] {
  const held = new Map<string, HeldQuote>();
  for (const r of allocRows) {
    held.set(r.assetId, {
      assetId: r.assetId,
      symbol: r.symbol,
      source: r.source,
      fetchedAt: latest.get(r.assetId)?.fetchedAt ?? null,
    });
  }
  return [...held.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/** What each transaction bought, keyed by transaction id. */
export function allocationsByTransaction(
  allocRows: readonly AllocRow[],
  prices: ReadonlyMap<string, number>
): Map<string, PricedAllocation[]> {
  const byTx = new Map<string, PricedAllocation[]>();
  for (const r of allocRows) {
    const list = byTx.get(r.transactionId) ?? [];
    list.push({
      symbol: r.symbol,
      quantity: parseFloat(r.quantity),
      invested: parseFloat(r.amount),
      priceAtPurchase: parseFloat(r.priceAtPurchase),
      price: prices.get(r.assetId) ?? null,
    });
    byTx.set(r.transactionId, list);
  }
  return byTx;
}

export type AllocRow = DerivedHoldingRow;
export type TxRow = {
  txId: string;
  methodId: string;
  type: "buy" | "withdrawal";
  date: Date | string;
  total: string;
  initialValue: string | null;
  currentValue: string | null;
  sourceTransactionId: string | null;
  investorId: string;
  fullName: string | null;
  email: string | null;
};

function buildOverview(
  methods: Awaited<ReturnType<typeof getMethodInvestors>>,
  allocRows: AllocRow[],
  prices: Map<string, number>,
  ownerUserId: string
): Omit<MarginOverview, "unpriced"> {
  const byMethod = new Map<string, AllocRow[]>();
  for (const r of allocRows) {
    const list = byMethod.get(r.methodId) ?? [];
    list.push(r);
    byMethod.set(r.methodId, list);
  }

  const computed = methods.map((m) => {
    const list = byMethod.get(m.methodId) ?? [];
    const meta = new Map(list.map((r) => [r.assetId, { symbol: r.symbol, name: r.name }]));
    const positions = netPositions(
      list.map((r) => ({
        assetId: r.assetId,
        quantity: parseFloat(r.quantity),
        amount: parseFloat(r.amount),
      }))
    );

    const holdings: MarginHolding[] = [...positions]
      .filter(([, p]) => Math.abs(p.quantity) > 1e-8)
      .map(([assetId, p]) => ({
        id: assetId,
        assetId,
        symbol: meta.get(assetId)?.symbol ?? "?",
        name: meta.get(assetId)?.name ?? "Unknown asset",
        quantity: p.quantity,
        price: prices.get(assetId) ?? null,
        costBasis: p.invested,
      }));

    const { liability, ownPosition } = splitLiability(m.investors, ownerUserId);
    return computeMethodMargin({
      methodId: m.methodId,
      methodName: m.methodName,
      liability,
      ownPosition,
      holdings,
    });
  });

  return {
    methods: computed,
    totals: totalMargin(computed),
    unconfigured: allocRows.length === 0,
  };
}

/**
 * Per person: the cash they put in (net of withdrawals), what they are owed,
 * and what their money actually holds — the units their buys bought MINUS the
 * units their withdrawals sold, at today's price.
 */
export function buildInvestors(
  txRows: TxRow[],
  allocRows: AllocRow[],
  prices: Map<string, number>,
  ownerUserId: string
): InvestorBreakdown[] {
  const allocByTx = new Map<string, AllocRow[]>();
  for (const r of allocRows) {
    const list = allocByTx.get(r.transactionId) ?? [];
    list.push(r);
    allocByTx.set(r.transactionId, list);
  }

  const byInvestor = new Map<string, InvestorBreakdown>();

  for (const t of txRows) {
    if (!byInvestor.has(t.investorId)) {
      byInvestor.set(t.investorId, {
        investorId: t.investorId,
        name: displayName(t),
        isOwn: t.investorId === ownerUserId,
        contributed: 0,
        withdrawn: 0,
        owed: 0,
        positions: [],
        positionValue: 0,
        profitLoss: 0,
      });
    }
    const inv = byInvestor.get(t.investorId)!;
    if (t.type === "buy") {
      inv.contributed += parseFloat(t.initialValue ?? t.total);
      inv.owed += parseFloat(t.currentValue ?? "0");
    } else {
      inv.withdrawn += parseFloat(t.total);
    }

    for (const a of allocByTx.get(t.txId) ?? []) {
      const existing = inv.positions.find((p) => p.symbol === a.symbol);
      if (existing) {
        existing.quantity += parseFloat(a.quantity);
        existing.invested += parseFloat(a.amount);
      } else {
        inv.positions.push({
          symbol: a.symbol,
          name: a.name,
          quantity: parseFloat(a.quantity),
          invested: parseFloat(a.amount),
          price: prices.get(a.assetId) ?? null,
          value: null,
        });
      }
    }
  }

  for (const inv of byInvestor.values()) {
    inv.contributed -= inv.withdrawn;
    // A position sold down to nothing is history, not a holding.
    inv.positions = inv.positions.filter((p) => Math.abs(p.quantity) > 1e-8);
    inv.positionValue = 0;
    for (const p of inv.positions) {
      p.value = p.price === null ? null : p.quantity * p.price;
      inv.positionValue += p.value ?? 0;
    }
    inv.profitLoss = inv.positionValue - inv.owed;
  }

  return [...byInvestor.values()].sort((a, b) => b.contributed - a.contributed);
}
