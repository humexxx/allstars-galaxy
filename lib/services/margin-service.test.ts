import type { SQL } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every statement is recorded and answered with the rows queued for its table.
const { statements, answers, start } = vi.hoisted(() => {
  const statements: { table: unknown; where?: SQL }[] = [];
  const answers = new Map<unknown, unknown[]>();
  function start(): Record<string, unknown> {
    const statement: { table: unknown; where?: SQL } = { table: null };
    statements.push(statement);
    const chain: Record<string, unknown> = {};
    chain.innerJoin = () => chain;
    chain.orderBy = () => chain;
    chain.from = (table: unknown) => {
      statement.table = table;
      return chain;
    };
    chain.where = (condition: SQL) => {
      statement.where = condition;
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(answers.get(statement.table) ?? []).then(resolve, reject);
    return chain;
  }
  return { statements, answers, start };
});

vi.mock("@/db", () => ({ db: { select: start, selectDistinctOn: start } }));
vi.mock("./allocation-service", () => ({ getDerivedHoldings: vi.fn() }));
vi.mock("./portfolio-service", () => ({ getMethodInvestors: vi.fn() }));

import { investmentMethods, methodAllocations, priceQuotes, transactions } from "@/db/schema";
import { buildMarginHistory } from "@/lib/finance/margin-history";

import {
  buildHistoryInput,
  buildInvestors,
  expectedManagedRate,
  getManagedAssets,
  getManagedOverview,
  summarizeManagedAssets,
  type AllocRow,
  type TxRow,
} from "./margin-service";
import { getDerivedHoldings } from "./allocation-service";
import { getMethodInvestors } from "./portfolio-service";

const OWNER = "owner";
const MARIA = "maria";
const GROWTH = "growth";

const tx = (over: Partial<TxRow>): TxRow => ({
  txId: "t",
  methodId: GROWTH,
  type: "buy",
  date: "2026-03-05T15:00:00Z",
  total: "10000.00",
  initialValue: "10000.00",
  currentValue: "9008.28",
  sourceTransactionId: null,
  investorId: MARIA,
  fullName: "María Fernández",
  email: "maria@example.test",
  ...over,
});

const alloc = (over: Partial<AllocRow>): AllocRow => ({
  transactionId: "buy",
  methodId: GROWTH,
  assetId: "spy",
  quantity: "10",
  amount: "6000",
  priceAtPurchase: "600",
  pricedOn: new Date("2026-03-05T00:00:00Z"),
  symbol: "SPY",
  name: "SPDR S&P 500 ETF Trust",
  source: "massive",
  ...over,
});

const BUY = tx({ txId: "buy" });
const WITHDRAWAL = tx({
  txId: "wd",
  type: "withdrawal",
  date: "2026-09-08T15:00:00Z",
  total: "1000.00",
  initialValue: null,
  currentValue: null,
  sourceTransactionId: "buy",
});

describe("buildInvestors", () => {
  it("nets withdrawals out of what a person contributed and of what they hold", () => {
    // A withdrawal SELLS units. Leaving its negative units out kept them in the
    // investor's position and overstated their money by the amount withdrawn;
    // a gross "contributed" made the promise read -6.6% when it had grown.
    const rows = buildInvestors(
      [BUY, WITHDRAWAL],
      [
        alloc({ transactionId: "buy", quantity: "10", amount: "6000" }),
        alloc({ transactionId: "wd", quantity: "-1", amount: "-700" }),
      ],
      new Map([["spy", 700]]),
      OWNER
    );

    expect(rows).toHaveLength(1);
    const maria = rows[0];
    expect(maria.contributed).toBe(9000);
    expect(maria.withdrawn).toBe(1000);
    expect(maria.owed).toBeCloseTo(9008.28, 6);
    expect(maria.positions[0].quantity).toBe(9);
    expect(maria.positionValue).toBe(6300);
    expect(maria.profitLoss).toBeCloseTo(6300 - 9008.28, 6);
  });
});

describe("buildHistoryInput", () => {
  const input = buildHistoryInput({
    owned: [{ id: GROWTH, name: "Growth Basket" }],
    txRows: [BUY, WITHDRAWAL, tx({ txId: "own", investorId: OWNER, date: "2026-04-02T00:00:00Z", total: "8000.00", initialValue: "8000.00", currentValue: "8000.00" })],
    // Nothing priced at all.
    allocRows: [],
    roiByMethod: new Map([[GROWTH, 0.00012]]),
    monthly: new Map(),
    ownerUserId: OWNER,
    today: "2026-10",
  });

  it("counts every contribution's cash, priced or not", () => {
    const series = buildMarginHistory({ ...input, prices: new Map(input.prices) });

    // 10,000 + 8,000 in, 1,000 out — with no allocation rows at all, which is
    // exactly when the old headline read "Contributed $0.00".
    expect(series.at(-1)!.invested).toBe(17000);
    expect(series.at(-1)!.deployed).toBe(0);
  });

  it("keeps the withdrawn money owed until the month it left", () => {
    const series = buildMarginHistory({ ...input, prices: new Map(input.prices) });
    const aug = series.find((p) => p.month === "2026-08")!;
    const sep = series.find((p) => p.month === "2026-09")!;

    // 10,000 compounding at 0.012%/month from March: five periods by August.
    expect(aug.liability).toBeCloseTo(10000 * Math.pow(1.00012, 5), 1);
    // September is after the withdrawal: the stored balance, one period back.
    expect(sep.liability).toBeCloseTo(9008.28 / 1.00012, 6);
    // The owner's own stake (8,000 today) is capital, never debt.
    expect(sep.ownPosition).toBeCloseTo(8000 / 1.00012, 6);
  });

  it("tags cash flows with investor and method so the chart filter can use them", () => {
    expect(input.cashFlows).toContainEqual({
      month: "2026-09",
      amount: -1000,
      investorId: MARIA,
      methodId: GROWTH,
    });
  });
});

describe("expectedManagedRate", () => {
  it("weights each method's expected return by what its holdings are worth", () => {
    const rate = expectedManagedRate(
      [
        { methodId: "safe", assets: 3000 },
        { methodId: "bold", assets: 1000 },
        { methodId: "empty", assets: 0 },
      ],
      new Map([
        ["safe", 1],
        ["bold", 2],
        ["empty", 9],
      ])
    );
    expect(rate).toBeCloseTo((3000 * 0.01 + 1000 * 0.02) / 4000, 10);
  });

  it("holds a method with no expectation flat, and nothing at all at 0", () => {
    expect(expectedManagedRate([{ methodId: "safe", assets: 2000 }], new Map([["safe", null]]))).toBe(0);
    expect(expectedManagedRate([], new Map())).toBe(0);
  });
});

describe("summarizeManagedAssets", () => {
  const point = (month: string, margin: number, liability: number) => ({
    month, deployed: liability + margin, liability, ownPosition: 0, margin, invested: 6700,
  });
  const investor = (isOwn: boolean, positionValue: number) => ({
    investorId: isOwn ? "me" : "y", name: "x", isOwn, contributed: 0, withdrawn: 0, owed: 0,
    positions: [], positionValue, profitLoss: 0,
  });

  it("counts other people's positions at market value, not the owner's own", () => {
    const s = summarizeManagedAssets([investor(false, 2663.05), investor(true, 500)], []);
    expect(s.value).toBeCloseTo(2663.05, 2);
    expect(s.allTimeMarginPercent).toBeNull();
  });

  it("measures the margin against what is owed, this month and to date", () => {
    const s = summarizeManagedAssets(
      [investor(false, 2663.05)],
      [point("2026-10", -5225.33, 7400), point("2026-11", -4768.73, 7431.78)]
    );
    expect(s.monthMarginPercent).toBeCloseTo((456.6 / 7431.78) * 100, 1); // +6.1%
    expect(s.allTimeMarginPercent).toBeCloseTo((-4768.73 / 7431.78) * 100, 1); // -64.2%
  });
});

describe("getManagedOverview", () => {
  const JULY = new Date("2026-07-31T21:00:00Z");
  const SEPTEMBER = new Date("2026-09-15T21:00:00Z");

  beforeEach(() => {
    statements.length = 0;
    answers.clear();
    vi.mocked(getMethodInvestors).mockReset().mockResolvedValue([]);
    vi.mocked(getDerivedHoldings).mockReset().mockResolvedValue([]);
  });

  function book(): void {
    answers.set(investmentMethods, [
      { id: GROWTH, name: "Growth Basket", monthlyRoi: "1.00", expectedMonthlyRoi: "2.50" },
    ]);
    answers.set(transactions, [BUY, WITHDRAWAL]);
    answers.set(methodAllocations, [{ methodId: GROWTH, assetId: "spy", percent: "100", symbol: "SPY" }]);
    answers.set(priceQuotes, [
      { assetId: "spy", month: "2026-07", price: "650", fetchedAt: JULY },
      { assetId: "spy", month: "2026-09", price: "700", fetchedAt: SEPTEMBER },
    ]);
    vi.mocked(getMethodInvestors).mockResolvedValue([
      {
        methodId: GROWTH,
        methodName: "Growth Basket",
        enabled: true,
        investors: [
          { userId: MARIA, email: null, fullName: "María", invested: 10000, holding: 9008.28, withdrawn: 1000 },
        ],
        totalInvested: 10000,
        totalHolding: 9008.28,
      },
    ]);
    vi.mocked(getDerivedHoldings).mockResolvedValue([
      alloc({ transactionId: "buy", quantity: "10", amount: "6000" }),
      alloc({ transactionId: "buy", assetId: "ada", symbol: "ADA", name: "Cardano", source: "coingecko", quantity: "5", amount: "4000", priceAtPurchase: "800" }),
      alloc({ transactionId: "wd", quantity: "-1", amount: "-700", priceAtPurchase: "700" }),
    ]);
  }

  it("sends every read before any has answered, each naming the owner", async () => {
    const pending = getManagedOverview(OWNER);
    const first = statements.map((s) => s.table as PgTable);
    await pending;

    expect(first).toEqual([investmentMethods, transactions, methodAllocations, priceQuotes]);
    expect(statements).toHaveLength(4);
    expect(getMethodInvestors).toHaveBeenCalledWith(OWNER);
    expect(getDerivedHoldings).toHaveBeenCalledWith(OWNER);
    for (const statement of statements) {
      const { sql, params } = new PgDialect().sqlToQuery(statement.where!);
      expect(sql).toMatch(/"investment_methods"\."owner_user_id" = \$\d/);
      expect(params).toContain(OWNER);
    }
  });

  it("values the book at each asset's newest price", async () => {
    book();
    const managed = await getManagedOverview(OWNER);

    expect(managed.overview.methods[0].assets).toBe(9 * 700);
    expect(managed.overview.unpriced).toBe(0);
    expect(managed.investors[0].positions.find((p) => p.symbol === "SPY")).toMatchObject({ quantity: 9, price: 700 });
    expect(managed.historyInput.prices).toEqual([
      ["spy|2026-07", 650],
      ["spy|2026-09", 700],
    ]);
  });

  it("answers the page's allocations and price ages from the same rows", async () => {
    book();
    const managed = await getManagedOverview(OWNER);

    expect(managed.heldQuotes).toEqual([
      { assetId: "ada", symbol: "ADA", source: "coingecko", fetchedAt: null },
      { assetId: "spy", symbol: "SPY", source: "massive", fetchedAt: SEPTEMBER },
    ]);
    expect(managed.allocationsByTransaction.get("buy")).toEqual([
      { symbol: "SPY", quantity: 10, invested: 6000, priceAtPurchase: 600, price: 700 },
      { symbol: "ADA", quantity: 5, invested: 4000, priceAtPurchase: 800, price: null },
    ]);
    expect(managed.allocationsByTransaction.get("wd")).toEqual([
      { symbol: "SPY", quantity: -1, invested: -700, priceAtPurchase: 700, price: 700 },
    ]);
  });

  it("keeps the expected return out of what the browser is sent", async () => {
    book();
    const { overview, history, historyInput, investors, allocations } = await getManagedOverview(OWNER);
    expect(JSON.stringify({ overview, history, historyInput, investors, allocations })).not.toMatch(/expected/i);
  });

  it("gives an account that runs no method an empty, unconfigured book", async () => {
    const managed = await getManagedOverview(OWNER);
    expect(managed.overview).toMatchObject({ methods: [], unconfigured: true, unpriced: 0 });
    expect(managed.history).toEqual([]);
    expect(managed.heldQuotes).toEqual([]);
    expect(managed.allocationsByTransaction.size).toBe(0);
  });

  it("weights the promised and expected returns without reading the methods again", async () => {
    book();
    const managed = await getManagedAssets(OWNER);
    expect(managed.expectedMonthlyRate).toBeCloseTo(0.025, 10);
    expect(managed.promisedMonthlyRate).toBeCloseTo(0.01, 10);
    expect(statements.filter((s) => s.table === investmentMethods)).toHaveLength(1);
  });
});
