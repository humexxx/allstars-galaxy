import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FinancePlan, FinancePlanWithLines } from "@/types/finance";
import type { PortfolioAsset } from "@/types/portfolio";

/**
 * What a projection reads besides the plan, with the real calibration and
 * engine: loaded per plan or once for several, the figures are the same.
 */

const METHOD = "method-1";
const rateRows = vi.fn(async (): Promise<{ id: string; monthlyRoi: string }[]> => [{ id: METHOD, monthlyRoi: "0.8000" }]);
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: () => rateRows() }) }) },
}));
vi.mock("@/lib/services/module-access-service", () => ({
  getDisabledModules: vi.fn(async () => []),
  isModuleEnabled: vi.fn(async () => true),
}));
vi.mock("./portfolio-service", () => ({
  getUserPortfolio: vi.fn(async () => ({ id: "portfolio-1" })),
  getPortfolioAssets: vi.fn(),
}));
vi.mock("./margin-service", () => ({
  getManagedAssets: vi.fn(async () => ({
    value: 6700,
    owed: 5000,
    monthMarginPercent: null,
    allTimeMarginPercent: null,
    expectedMonthlyRate: 0.02,
    promisedMonthlyRate: 0.01,
  })),
  getManagedMarginHistory: vi.fn(async () => []),
}));
vi.mock("./trading-journal-service", () => ({
  getTradingJournal: vi.fn(async () => ({ equity: [] })),
  getTradingSummary: vi.fn(async () => ({
    balance: 250,
    asOf: "2026-11-02",
    monthlyGrowthRate: 0.03,
    growthMonths: 2,
  })),
}));
vi.mock("./finance-confirmation-service", () => ({
  getLatestConfirmation: vi.fn(async () => ({
    id: "c1",
    confirmationMonth: "2026-10-20",
    confirmedSavings: "900.00",
    confirmedInvestments: "50.00",
    source: "user",
    debtConfirmations: [],
  })),
  autoConfirmSkippedPeriods: vi.fn(),
}));

import { getLatestConfirmation } from "./finance-confirmation-service";
import {
  getAutoInvestRate,
  getPortfolioPositionForUser,
  loadProjectionInputs,
  projectionOptionsFor,
  projectionOptionsOf,
} from "./finance-projection-inputs";
import { loadCalibratedView, loadPlanViewInputs } from "./finance-snapshot-service";
import { getManagedAssets } from "./margin-service";
import { getDisabledModules } from "./module-access-service";
import { getPortfolioAssets, getUserPortfolio } from "./portfolio-service";
import { getTradingSummary } from "./trading-journal-service";

const USER = "user-1";
const TODAY = new Date(Date.UTC(2026, 10, 3));

const asset = (holdingAmount: number, monthlyRoi: string): PortfolioAsset =>
  ({ holdingAmount, investmentMethod: { monthlyRoi } }) as unknown as PortfolioAsset;

const plan = (overrides: Partial<FinancePlanWithLines> = {}): FinancePlanWithLines =>
  ({
    id: "plan-1",
    userId: USER,
    name: "Plan",
    startMonth: new Date(Date.UTC(2026, 9, 1)),
    monthsAhead: 24,
    initialSavings: "100.00",
    initialInvestments: "0.00",
    monthlySavingsRate: "0",
    includePortfolio: false,
    surplusToDebtsPercent: "0",
    debtStrategy: "none",
    autoInvestPercent: "0.5000",
    autoInvestMethodId: null,
    autoInvestCustomRate: null,
    confirmationDayOfMonth: 1,
    balancesAsOf: "2026-10-01",
    createdAt: new Date(Date.UTC(2026, 9, 1)),
    incomes: [
      {
        id: "i1",
        name: "Salary",
        monthlyAmount: "3000.00",
        kind: "recurring",
        dayOfMonth: 1,
        date: null,
        startDate: null,
        endDate: null,
        recurrenceType: "monthly_day",
        recurrenceStart: null,
        owedToMe: false,
      },
    ],
    expenses: [],
    debts: [],
    overrides: [],
    ...overrides,
  }) as unknown as FinancePlanWithLines;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDisabledModules).mockResolvedValue([]);
  vi.mocked(getUserPortfolio).mockResolvedValue({ id: "portfolio-1" } as never);
  vi.mocked(getPortfolioAssets).mockResolvedValue([asset(1000, "0.7000"), asset(0, "9.0000"), asset(3000, "1.1000")]);
});

describe("getPortfolioPositionForUser", () => {
  it("gives the holdings' total and their value-weighted return off one read", async () => {
    const position = await getPortfolioPositionForUser(USER);
    expect(position.value).toBe(4000);
    expect(position.monthlyGrowthRate).toBeCloseTo((1000 * 0.007 + 3000 * 0.011) / 4000, 12);
    expect(getPortfolioAssets).toHaveBeenCalledTimes(1);
  });

  it("is zero without a portfolio, or with nothing held in it", async () => {
    vi.mocked(getUserPortfolio).mockResolvedValueOnce(null);
    expect(await getPortfolioPositionForUser(USER)).toEqual({ value: 0, monthlyGrowthRate: 0 });
    vi.mocked(getPortfolioAssets).mockResolvedValueOnce([asset(0, "1.0000")]);
    expect(await getPortfolioPositionForUser(USER)).toEqual({ value: 0, monthlyGrowthRate: 0 });
  });
});

describe("getAutoInvestRate", () => {
  it("uses the plan's own return when it has one, without looking up the method", async () => {
    const rate = await getAutoInvestRate({
      autoInvestCustomRate: "0.012000",
      autoInvestMethodId: "method-1",
    } as unknown as FinancePlan);
    expect(rate).toBeCloseTo(0.012, 6);
    expect(rateRows).not.toHaveBeenCalled();
  });
});

describe("projectionOptionsFor", () => {
  it("adds the portfolio, the managed money and the journal", async () => {
    expect(await projectionOptionsFor(plan({ includePortfolio: true, autoInvestMethodId: METHOD }), USER)).toEqual({
      portfolioValue: 4000 + 6700,
      portfolioHeldValue: 6700,
      portfolioHeldMonthlyGrowthRate: 0.02,
      portfolioClaims: 5000,
      portfolioClaimsMonthlyRate: 0.01,
      portfolioMonthlyGrowthRate: expect.closeTo(0.01, 12),
      tradingValue: 250,
      tradingAsOf: new Date(Date.UTC(2026, 10, 2)),
      tradingMonthlyRate: 0.03,
      autoInvestRate: 0.008,
      overrides: [],
      asOf: null,
    });
  });

  it.each([
    ["the plan leaves it out", false, []],
    ["the module is off", true, ["portfolio"]],
  ] as const)("reads and counts no portfolio when %s", async (_why, includePortfolio, off) => {
    vi.mocked(getDisabledModules).mockResolvedValue([...off]);
    const options = await projectionOptionsFor(plan({ includePortfolio }), USER);
    expect(options).toMatchObject({ portfolioValue: 0, portfolioClaims: 0, portfolioMonthlyGrowthRate: 0, tradingValue: 250 });
    expect(getPortfolioAssets).not.toHaveBeenCalled();
    expect(getManagedAssets).not.toHaveBeenCalled();
  });

  it("counts no journal when Trading is off", async () => {
    vi.mocked(getDisabledModules).mockResolvedValue(["trading"]);
    expect(await projectionOptionsFor(plan(), USER)).toMatchObject({ tradingValue: 0, tradingAsOf: null });
    expect(getTradingSummary).not.toHaveBeenCalled();
  });
});

describe("projectionOptionsOf", () => {
  it("leaves the portfolio out of a plan that excludes it, though it was loaded", async () => {
    const inputs = await loadProjectionInputs(USER, { portfolio: true });
    expect(projectionOptionsOf(plan(), inputs, 0)).toMatchObject({ portfolioValue: 0, portfolioClaims: 0 });
  });

  it("refuses a plan that includes a portfolio nobody loaded, instead of projecting it at zero", async () => {
    const inputs = await loadProjectionInputs(USER, { portfolio: false });
    expect(() => projectionOptionsOf(plan({ includePortfolio: true }), inputs, 0)).toThrow("was not loaded");
  });
});

describe("loadPlanViewInputs", () => {
  const plans = [
    plan({ id: "none" }),
    plan({ id: "portfolio", includePortfolio: true }),
    plan({ id: "method", autoInvestMethodId: METHOD }),
    plan({ id: "own-rate", autoInvestMethodId: METHOD, autoInvestCustomRate: "0.012000" }),
  ];

  it.each([[[]], [["portfolio"]], [["trading"]]] as const)(
    "gives each plan the view it gets on its own (modules off: %s)",
    async (off) => {
      vi.mocked(getDisabledModules).mockResolvedValue([...off]);
      const alone = [];
      for (const p of plans) alone.push(await loadCalibratedView(p, USER, TODAY, { timeZone: "UTC" }));
      const inputsOf = await loadPlanViewInputs(plans, USER);
      const together = [];
      for (const p of plans) {
        together.push(await loadCalibratedView(p, USER, TODAY, { timeZone: "UTC" }, inputsOf(p)));
      }
      expect(together).toEqual(alone);
    }
  );

  it("treats a method that is gone as no return", async () => {
    rateRows.mockResolvedValueOnce([]);
    const gone = plan({ autoInvestMethodId: "gone" });
    expect((await loadPlanViewInputs([gone], USER))(gone).autoInvestRate).toBe(0);
  });

  it("reads everything once however many plans, and the portfolio only when one includes it", async () => {
    const inputsOf = await loadPlanViewInputs(plans, USER);
    await Promise.all(plans.map((p) => loadCalibratedView(p, USER, TODAY, {}, inputsOf(p))));
    for (const read of [getLatestConfirmation, getDisabledModules, getPortfolioAssets, getManagedAssets, getTradingSummary, rateRows]) {
      expect(read).toHaveBeenCalledTimes(1);
    }

    vi.mocked(getPortfolioAssets).mockClear();
    await loadPlanViewInputs([plans[0], plans[2]], USER);
    expect(getPortfolioAssets).not.toHaveBeenCalled();
  });
});
