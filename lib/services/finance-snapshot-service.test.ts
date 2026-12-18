import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// finance-snapshot-service.ts exercises these db shapes:
//   - chainable select: db.select(...).from(...).where(...)[.orderBy(...).limit(...)]
//   - simple insert: db.insert(table).values(payload) (awaited)
//   - chainable delete: db.delete(table).where(...) (awaited)
// We mock @/db at the import boundary and stub each per test so call args can
// be inspected directly. Selects use a thenable chain so the same builder can
// stand in for both `.from().where()` and `.from().where().orderBy().limit()`
// terminations.

const selectImpl = vi.fn();
const insertImpl = vi.fn();
const deleteImpl = vi.fn();

vi.mock("@/db", () => ({
  db: {
    select: (...args: unknown[]) => selectImpl(...args),
    insert: (...args: unknown[]) => insertImpl(...args),
    delete: (...args: unknown[]) => deleteImpl(...args),
    // A snapshot and its debt rows are written together; the handle takes the
    // same stubs, so a test reads both inserts off `insertImpl`.
    transaction: (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        insert: (...args: unknown[]) => insertImpl(...args),
        delete: (...args: unknown[]) => deleteImpl(...args),
      }),
  },
}));

// Dependencies pulled in by the service. We stub them at the import boundary
// so we never execute the real projection / portfolio machinery.
const getPlanWithLinesMock = vi.fn();
const getPortfolioValueForUserMock = vi.fn();
const getAutoInvestRateMock = vi.fn();
const getAutoInvestRatesMock = vi.fn();
const projectPlanMock = vi.fn();
vi.mock("./finance-plan-service", () => ({
  getPlanWithLines: (...args: unknown[]) => getPlanWithLinesMock(...args),
  getMainPlan: vi.fn(async () => null),
  getAutoInvestRates: (...args: unknown[]) => getAutoInvestRatesMock(...args),
  // Mirrors the real helper: portfolio lookups only when the plan includes
  // it, and the auto-invest rate looked up unless the caller already has it.
  projectionOptionsFor: async (
    plan: { includePortfolio: boolean; overrides: unknown; asOf?: Date | null },
    userId: string,
    prefetched: { autoInvestRate?: number } = {}
  ) => ({
    portfolioValue: plan.includePortfolio ? await getPortfolioValueForUserMock(userId) : 0,
    portfolioMonthlyGrowthRate: 0,
    autoInvestRate: prefetched.autoInvestRate ?? (await getAutoInvestRateMock(plan)),
    overrides: plan.overrides,
    asOf: plan.asOf ?? null,
  }),
}));

// The engine is swapped for a stub so each test controls the months it sees.
vi.mock("@/lib/finance/projection", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/finance/projection")>()),
  projectPlan: (...args: unknown[]) => projectPlanMock(...args),
}));

const getLatestConfirmationMock = vi.fn();
const autoConfirmSkippedPeriodsMock = vi.fn();
vi.mock("./finance-confirmation-service", () => ({
  getLatestConfirmation: (...args: unknown[]) =>
    getLatestConfirmationMock(...args),
  autoConfirmSkippedPeriods: (...args: unknown[]) =>
    autoConfirmSkippedPeriodsMock(...args),
}));

const getManagedMarginHistoryMock = vi.fn();
vi.mock("./margin-service", () => ({
  getManagedMarginHistory: (...args: unknown[]) => getManagedMarginHistoryMock(...args),
}));

vi.mock("./trading-journal-service", () => ({
  getTradingJournal: async () => ({ equity: [] }),
  getTradingSummary: async () => null,
}));

import {
  calibratePlan,
  createConfirmationSnapshot,
  createDailyFinanceSnapshots,
  getProjectedStateForMonth,
  getRecentMonthlySnapshots,
  loadCalibratedView,
  loadPlanOverviews,
  restateOpeningBalances,
  movesOn,
} from "./finance-snapshot-service";
import { alignTimelineToday, buildPlanTimeline, debtFreeMonthsFromNow, debtPaidDown } from "@/lib/finance/chart-series";
import type {
  ConfirmationWithDebts,
  FinancePlanWithLines,
  ProjectionMonth,
} from "@/types/finance";

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_PLAN_ID = "33333333-3333-3333-3333-333333333333";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const OTHER_USER_ID = "44444444-4444-4444-4444-444444444444";

// ---------- helpers ----------

function buildPlan(
  overrides: Partial<FinancePlanWithLines> = {}
): FinancePlanWithLines {
  const base = {
    id: PLAN_ID,
    userId: USER_ID,
    name: "Test Plan",
    isMain: true,
    description: null,
    startMonth: new Date(Date.UTC(2026, 0, 1)),
    monthsAhead: 12,
    initialSavings: "1000",
    monthlySavingsRate: "0",
    includePortfolio: false,
    surplusToDebtsPercent: "0",
    debtStrategy: "avalanche",
    confirmationDayOfMonth: 1,
    autoInvestPercent: "0",
    autoInvestMethodId: null,
    initialInvestments: "500",
    color: "var(--chart-1)",
    createdAt: new Date(),
    updatedAt: new Date(),
    incomes: [],
    expenses: [],
    debts: [],
    overrides: [],
    ...overrides,
  };
  return base as unknown as FinancePlanWithLines;
}

function buildProjectionMonth(
  overrides: Partial<ProjectionMonth> = {}
): ProjectionMonth {
  return {
    monthOffset: 0,
    date: new Date(Date.UTC(2026, 4, 1)),
    income: 5000,
    expenses: 2000,
    scheduledDebtPayments: 0,
    extraDebtPayments: 0,
    debtPayments: 0,
    totalInterestAccrued: 0,
    cashFlow: 3000,
    savings: 12000,
    savingsInterest: 0,
    investments: 5000,
    investmentsContribution: 0,
    investmentsInterest: 0,
    totalDebt: 0,
    portfolioValue: 0,
    receivables: 0,
    netWorth: 17000,
    preAsOfCashFlow: 0,
    debts: [],
    ...overrides,
  };
}

// Build a Drizzle-style select chain that is also a thenable. Every builder
// method returns the same object; awaiting at ANY point resolves with `rows`.
// This covers `.from().where()`, `.from().where().orderBy()`, and
// `.from().where().orderBy().limit()` shapes with one helper.
function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    then: (
      resolve: (v: unknown) => unknown,
      reject?: (e: unknown) => unknown
    ): Promise<unknown> => Promise.resolve(rows).then(resolve, reject),
  };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

function makeInsertChain(snapshotId = "snap-id") {
  // Two shapes are exercised:
  //   - snapshot parent: db.insert(t).values(payload).returning({ id })
  //   - debt children:   await db.insert(t).values(payload)
  // So `values()` returns an object that is BOTH awaitable (thenable resolving
  // undefined) AND carries `.returning()` (resolving the inserted id rows).
  const valuesResult = {
    returning: vi.fn().mockResolvedValue([{ id: snapshotId }]),
    then: (
      resolve: (v: unknown) => unknown,
      reject?: (e: unknown) => unknown
    ): Promise<unknown> => Promise.resolve(undefined).then(resolve, reject),
  };
  const chain = {
    values: vi.fn().mockReturnValue(valuesResult),
  };
  return chain;
}

// The plan read is scoped to the user, so it is the ownership check too. A
// test that needs a particular plan queues it after this default.
afterEach(() => {
  selectImpl.mockReset();
  insertImpl.mockReset();
  deleteImpl.mockReset();
  getPlanWithLinesMock.mockReset();
  getPortfolioValueForUserMock.mockReset();
  getAutoInvestRateMock.mockReset();
  getAutoInvestRatesMock.mockReset();
  projectPlanMock.mockReset();
  getLatestConfirmationMock.mockReset();
  autoConfirmSkippedPeriodsMock.mockReset();
  vi.useRealTimers();
});

// ---------- createConfirmationSnapshot ----------

describe("createConfirmationSnapshot", () => {
  beforeEach(() => {
    getLatestConfirmationMock.mockResolvedValue(null);
    getPortfolioValueForUserMock.mockResolvedValue(0);
    getAutoInvestRateMock.mockResolvedValue(0);
  });

  it("inserts a snapshot row tagged as 'confirmation' with the OPENING state", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(
      buildPlan({ startMonth: new Date(Date.UTC(2026, 0, 1)) })
    );
    // Snapshots record the period OPENING (= previous period's close), not the
    // projected period close. Date in period 1 → opening = month[0].
    projectPlanMock.mockReturnValueOnce({
      months: [
        buildProjectionMonth({
          monthOffset: 0,
          savings: 100,
          investments: 200,
          totalDebt: 50,
          netWorth: 250,
        }),
        buildProjectionMonth({
          monthOffset: 1,
          savings: 999,
          investments: 888,
          totalDebt: 0,
          netWorth: 1887,
        }),
      ],
    });

    const insertChain = makeInsertChain();
    insertImpl.mockReturnValueOnce(insertChain);

    const date = new Date(Date.UTC(2026, 1, 15));
    const result = await createConfirmationSnapshot(PLAN_ID, USER_ID, date);

    expect(result).toEqual({ created: true });
    // No debts on month[0] → only the parent snapshot insert, no child rows.
    expect(insertImpl).toHaveBeenCalledOnce();
    expect(insertChain.values).toHaveBeenCalledOnce();
    const payload = insertChain.values.mock.calls[0][0];
    expect(payload).toMatchObject({
      planId: PLAN_ID,
      date,
      savings: "100.00",
      investments: "200.00",
      totalDebt: "50.00",
      netWorth: "250.00",
      source: "confirmation",
    });
    // Confirmation snapshots NEVER consult the idempotency lookup — there
    // should be no select calls (no ownership check either, by design).
    expect(selectImpl).not.toHaveBeenCalled();
  });

  it("stores net worth without money owed to the user, which is added on read", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(
      buildPlan({ startMonth: new Date(Date.UTC(2026, 0, 1)) })
    );
    projectPlanMock.mockReturnValueOnce({
      months: [
        buildProjectionMonth({ savings: 100, investments: 200, totalDebt: 50, receivables: 4000, netWorth: 4250 }),
        buildProjectionMonth({ monthOffset: 1 }),
      ],
    });
    const insertChain = makeInsertChain();
    insertImpl.mockReturnValueOnce(insertChain);

    await createConfirmationSnapshot(PLAN_ID, USER_ID, new Date(Date.UTC(2026, 1, 15)));

    expect(insertChain.values.mock.calls[0][0]).toMatchObject({ netWorth: "250.00" });
  });

  it("writes a per-debt breakdown child row for each debt in the state", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(
      buildPlan({ startMonth: new Date(Date.UTC(2026, 0, 1)) })
    );
    projectPlanMock.mockReturnValueOnce({
      months: [
        buildProjectionMonth({
          monthOffset: 0,
          savings: 100,
          totalDebt: 1500,
          debts: [
            {
              debtId: "d1",
              name: "Card",
              balance: 1000,
              scheduledPayment: 0,
              extraPayment: 0,
              interestAccrued: 0,
              payments: [],
            },
            {
              debtId: "d2",
              name: "Loan",
              balance: 500,
              scheduledPayment: 0,
              extraPayment: 0,
              interestAccrued: 0,
              payments: [],
            },
          ],
        }),
        buildProjectionMonth({ monthOffset: 1 }),
      ],
    });

    const parentChain = makeInsertChain("snap-xyz");
    const childChain = makeInsertChain();
    insertImpl
      .mockReturnValueOnce(parentChain)
      .mockReturnValueOnce(childChain);

    await createConfirmationSnapshot(
      PLAN_ID,
      USER_ID,
      new Date(Date.UTC(2026, 1, 15))
    );

    expect(insertImpl).toHaveBeenCalledTimes(2);
    expect(childChain.values).toHaveBeenCalledOnce();
    const debtRows = childChain.values.mock.calls[0][0];
    expect(debtRows).toEqual([
      { snapshotId: "snap-xyz", debtId: "d1", debtKey: "d1", balance: "1000.00" },
      { snapshotId: "snap-xyz", debtId: "d2", debtKey: "d2", balance: "500.00" },
    ]);
  });

  it("writes nothing for a what-if plan: history is the main plan's", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(buildPlan({ isMain: false }));

    const result = await createConfirmationSnapshot(PLAN_ID, USER_ID, new Date(Date.UTC(2026, 1, 15)));

    expect(result).toEqual({ created: false });
    expect(insertImpl).not.toHaveBeenCalled();
  });

  it("returns { created: false } when the plan cannot be loaded", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(null);

    const result = await createConfirmationSnapshot(
      PLAN_ID,
      USER_ID,
      new Date(Date.UTC(2026, 0, 15))
    );

    expect(result).toEqual({ created: false });
    expect(insertImpl).not.toHaveBeenCalled();
  });

  it("returns { created: false } when projection has no months", async () => {
    getPlanWithLinesMock.mockResolvedValueOnce(buildPlan());
    projectPlanMock.mockReturnValueOnce({ months: [] });

    const result = await createConfirmationSnapshot(
      PLAN_ID,
      USER_ID,
      new Date(Date.UTC(2026, 0, 15))
    );

    expect(result).toEqual({ created: false });
    expect(insertImpl).not.toHaveBeenCalled();
  });
});

// ---------- createManualFinanceSnapshot ----------

// ---------- createDailyFinanceSnapshots ----------

describe("createDailyFinanceSnapshots", () => {
  beforeEach(() => {
    getLatestConfirmationMock.mockResolvedValue(null);
    getPortfolioValueForUserMock.mockResolvedValue(0);
    getAutoInvestRateMock.mockResolvedValue(0);
  });

  it("returns zeroed counters when there are no plans", async () => {
    // First select: list plans → empty.
    selectImpl.mockReturnValueOnce(makeSelectChain([]));

    const today = new Date(Date.UTC(2026, 0, 5));
    const result = await createDailyFinanceSnapshots(today);

    expect(result).toEqual({
      date: today,
      snapshotsCreated: 0,
      totalPlans: 0,
      errors: [],
    });
  });

  it("creates one snapshot per plan when no cron snapshot exists for the day", async () => {
    // First select: list plans → two rows.
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        { id: PLAN_ID, userId: USER_ID },
        { id: OTHER_PLAN_ID, userId: USER_ID },
      ])
    );

    // For each plan, createSnapshotForPlan runs idempotency check (select → []).
    selectImpl.mockReturnValueOnce(makeSelectChain([]));
    selectImpl.mockReturnValueOnce(makeSelectChain([]));

    getPlanWithLinesMock
      .mockResolvedValueOnce(buildPlan({ id: PLAN_ID }))
      .mockResolvedValueOnce(buildPlan({ id: OTHER_PLAN_ID }));
    projectPlanMock
      .mockReturnValueOnce({ months: [buildProjectionMonth()] })
      .mockReturnValueOnce({ months: [buildProjectionMonth()] });

    const insertA = makeInsertChain();
    const insertB = makeInsertChain();
    insertImpl.mockReturnValueOnce(insertA).mockReturnValueOnce(insertB);

    const today = new Date(Date.UTC(2026, 0, 5));
    const result = await createDailyFinanceSnapshots(today);

    expect(result.snapshotsCreated).toBe(2);
    expect(result.totalPlans).toBe(2);
    expect(result.errors).toEqual([]);
    expect(insertA.values.mock.calls[0][0].source).toBe("system_cron");
    expect(insertB.values.mock.calls[0][0].source).toBe("system_cron");
  });

  it("skips plans that already have a system_cron snapshot for the same calendar day", async () => {
    selectImpl.mockReturnValueOnce(
      makeSelectChain([{ id: PLAN_ID, userId: USER_ID }])
    );
    // Idempotency check returns an existing row → no insert.
    selectImpl.mockReturnValueOnce(makeSelectChain([{ id: "existing-snap" }]));

    getPlanWithLinesMock.mockResolvedValueOnce(buildPlan());

    const today = new Date(Date.UTC(2026, 0, 5));
    const result = await createDailyFinanceSnapshots(today);

    expect(result.snapshotsCreated).toBe(0);
    expect(result.totalPlans).toBe(1);
    expect(insertImpl).not.toHaveBeenCalled();
    expect(projectPlanMock).not.toHaveBeenCalled();
  });

  it("collects per-plan errors and continues with the rest", async () => {
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        { id: PLAN_ID, userId: USER_ID },
        { id: OTHER_PLAN_ID, userId: USER_ID },
      ])
    );

    // Plan 1 blows up inside getPlanWithLines. Plan 2 proceeds normally.
    getPlanWithLinesMock
      .mockRejectedValueOnce(new Error("kaboom"))
      .mockResolvedValueOnce(buildPlan({ id: OTHER_PLAN_ID }));

    // Only plan 2 reaches the idempotency check + insert.
    selectImpl.mockReturnValueOnce(makeSelectChain([]));
    projectPlanMock.mockReturnValueOnce({ months: [buildProjectionMonth()] });
    insertImpl.mockReturnValueOnce(makeInsertChain());

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const today = new Date(Date.UTC(2026, 0, 5));
    const result = await createDailyFinanceSnapshots(today);

    expect(result.snapshotsCreated).toBe(1);
    expect(result.totalPlans).toBe(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain(PLAN_ID);
    expect(result.errors[0]).toContain("kaboom");

    errSpy.mockRestore();
  });

  it("decides period boundaries on the earliest calendar day on Earth (UTC−12)", async () => {
    const { periodStartFor } = await import("@/lib/finance/period");
    const run = async (instant: Date): Promise<{ day: Date; stored: Date }> => {
      selectImpl.mockReturnValueOnce(makeSelectChain([{ id: PLAN_ID, userId: USER_ID }]));
      selectImpl.mockReturnValueOnce(makeSelectChain([]));
      getPlanWithLinesMock.mockResolvedValueOnce(buildPlan());
      projectPlanMock.mockReturnValueOnce({ months: [buildProjectionMonth()] });
      const insert = makeInsertChain();
      insertImpl.mockReturnValueOnce(insert);
      await createDailyFinanceSnapshots(instant);
      const day = autoConfirmSkippedPeriodsMock.mock.calls.at(-1)![2] as Date;
      return { day, stored: insert.values.mock.calls[0][0].date as Date };
    };

    // Midnight UTC on Oct 1 is still Sep 30 noon in UTC−12: September is open
    // there, so it is not closed (nor auto-confirmed) for anybody yet.
    const midnight = await run(new Date(Date.UTC(2026, 9, 1, 0, 0)));
    expect(midnight.day).toEqual(new Date(Date.UTC(2026, 8, 30)));
    expect(periodStartFor(midnight.day, 1)).toEqual(new Date(Date.UTC(2026, 8, 1)));
    expect(midnight.stored).toEqual(midnight.day);

    // By noon UTC, Oct 1 has begun everywhere: September has closed.
    const noon = await run(new Date(Date.UTC(2026, 9, 1, 12, 0)));
    expect(noon.day).toEqual(new Date(Date.UTC(2026, 9, 1)));
    expect(periodStartFor(noon.day, 1)).toEqual(new Date(Date.UTC(2026, 9, 1)));
  });

  it("defaults `today` to current time when omitted", async () => {
    vi.useFakeTimers();
    const now = new Date(Date.UTC(2026, 7, 22, 8, 30));
    vi.setSystemTime(now);

    selectImpl.mockReturnValueOnce(makeSelectChain([]));

    const result = await createDailyFinanceSnapshots();

    expect(result.date).toEqual(now);
  });
});

// ---------- deleteManualFinanceSnapshots ----------

// ---------- listSnapshots ----------

// ---------- getRecentMonthlySnapshots ----------

describe("getRecentMonthlySnapshots", () => {
  it("throws when the plan isn't owned by the user", async () => {

    await expect(
      getRecentMonthlySnapshots(buildPlan({ userId: OTHER_USER_ID }), USER_ID)
    ).rejects.toThrow("Plan not found");
    // Refused on the row it was handed: no ownership query, no history read.
    expect(selectImpl).not.toHaveBeenCalled();
  });

  it("returns an empty array when there are no rows", async () => {
    selectImpl.mockReturnValueOnce(makeSelectChain([]));

    const result = await getRecentMonthlySnapshots(
      buildPlan(),
      USER_ID,
      3,
      new Date(Date.UTC(2026, 5, 15))
    );

    expect(result).toEqual([]);
  });

  it("keeps each month's opening — its first snapshot — and sorts ascending", async () => {
    // Rows come back desc by date (per the orderBy). Three are in May 2026:
    // the cron's later rows already carry May's own payments, so the first
    // one is May's checkpoint.
    const may15 = new Date(Date.UTC(2026, 4, 15));
    const may10 = new Date(Date.UTC(2026, 4, 10));
    const may1 = new Date(Date.UTC(2026, 4, 1));
    const apr20 = new Date(Date.UTC(2026, 3, 20));
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        {
          date: may15,
          savings: "300.00",
          investments: "400.00",
          totalDebt: "50.00",
          netWorth: "650.00",
        },
        {
          date: may10,
          savings: "290.00",
          investments: "390.00",
          totalDebt: "55.00",
          netWorth: "625.00",
        },
        {
          date: may1,
          savings: "280.00",
          investments: "380.00",
          totalDebt: "60.00",
          netWorth: "600.00",
        },
        {
          date: apr20,
          savings: "200.00",
          investments: "300.00",
          totalDebt: "70.00",
          netWorth: "430.00",
        },
      ])
    );

    const result = await getRecentMonthlySnapshots(
      buildPlan(),
      USER_ID,
      3,
      new Date(Date.UTC(2026, 5, 15))
    );

    expect(result).toHaveLength(2);
    expect(result[0].date).toEqual(apr20);
    expect(result[1].date).toEqual(may1);
    expect(result[1].savings).toBe(280);
    expect(result[1].investments).toBe(380);
    expect(result[1].totalDebt).toBe(60);
    expect(result[1].netWorth).toBe(600);
  });

  it("a confirmation is its period's checkpoint, however late in it", async () => {
    const oct30 = new Date(Date.UTC(2026, 9, 30));
    const oct18 = new Date(Date.UTC(2026, 9, 18));
    const oct5 = new Date(Date.UTC(2026, 9, 5));
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        { source: "system_cron", date: oct30, savings: "0", investments: "0", totalDebt: "61705", netWorth: "-61705" },
        { source: "confirmation", date: oct18, savings: "0", investments: "0", totalDebt: "61705", netWorth: "-61705" },
        { source: "system_cron", date: oct5, savings: "0", investments: "640", totalDebt: "60270", netWorth: "-59630" },
      ])
    );

    const result = await getRecentMonthlySnapshots(
      buildPlan(),
      USER_ID,
      3,
      new Date(Date.UTC(2026, 10, 8)),
      5
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ date: oct18, totalDebt: 61705, confirmed: true });
  });

  it("adds what is still owed to the user on each snapshot's day", async () => {
    const owedPlan = (
      buildPlan({
        incomes: [
          {
            id: "father",
            name: "Padre",
            monthlyAmount: "4000",
            kind: "one_time",
            owedToMe: true,
            dayOfMonth: null,
            date: "2026-11-30",
            startDate: null,
            endDate: null,
            recurrenceType: "monthly_day",
            weekOfMonth: null,
            dayOfWeek: null,
            intervalMonths: null,
            recurrenceStart: null,
          },
        ] as never,
      })
    );
    const oct5 = new Date(Date.UTC(2026, 9, 5));
    const dec5 = new Date(Date.UTC(2026, 11, 5));
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        // Rows store cash net worth; the repayment landed in between.
        { date: dec5, savings: "4100", investments: "0", totalDebt: "0", netWorth: "4100" },
        { date: oct5, savings: "100", investments: "0", totalDebt: "0", netWorth: "100" },
      ])
    );

    const result = await getRecentMonthlySnapshots(
      owedPlan,
      USER_ID,
      6,
      new Date(Date.UTC(2026, 11, 15))
    );

    expect(result.map((r) => r.netWorth)).toEqual([4100, 4100]);
    expect(result.map((r) => r.receivables)).toEqual([4000, 0]);
  });

  it("adds the managed margin of each point's month to a past that recorded none", async () => {
    getManagedMarginHistoryMock.mockResolvedValueOnce([
      { month: "2026-09", deployed: 4000, liability: 7300, ownPosition: 0, margin: -3300, invested: 6700 },
      { month: "2026-10", deployed: 3000, liability: 7400, ownPosition: 0, margin: -4400, invested: 6700 },
    ]);
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        { date: new Date(Date.UTC(2026, 9, 5)), savings: "0", investments: "0", totalDebt: "100", netWorth: "-100", portfolioValue: null },
        { date: new Date(Date.UTC(2026, 8, 5)), savings: "0", investments: "0", totalDebt: "100", netWorth: "-100", portfolioValue: null },
      ])
    );

    const result = await getRecentMonthlySnapshots(buildPlan({ includePortfolio: true }), USER_ID, 3, new Date(Date.UTC(2026, 10, 8)), 5);

    expect(result.map((r) => [r.netWorth, r.portfolioValue, r.portfolioClaims])).toEqual([
      [-100 + 4000 - 7300, 4000, 7300],
      [-100 + 3000 - 7400, 3000, 7400],
    ]);
  });

  it("buckets by accounting PERIOD (anchorDay) so straddling snapshots collapse per period", async () => {
    // anchorDay=15 → periods are e.g. Feb 15–Mar 14, Mar 15–Apr 14. Feb 28 and
    // Mar 5 BOTH belong to the Feb-15 period and must collapse to one point
    // (the first, Feb 28). A calendar-month dedup would wrongly keep both.
    const mar5 = new Date(Date.UTC(2026, 2, 5));
    const feb28 = new Date(Date.UTC(2026, 1, 28));
    const apr20 = new Date(Date.UTC(2026, 3, 20)); // Apr 15 period
    selectImpl.mockReturnValueOnce(
      makeSelectChain([
        { date: mar5, savings: "30", investments: "40", totalDebt: "5", netWorth: "65" },
        { date: feb28, savings: "29", investments: "39", totalDebt: "6", netWorth: "62" },
        { date: apr20, savings: "20", investments: "30", totalDebt: "7", netWorth: "43" },
      ])
    );

    const result = await getRecentMonthlySnapshots(
      buildPlan(),
      USER_ID,
      6,
      new Date(Date.UTC(2026, 4, 1)),
      15
    );

    // Two periods: Feb15 (represented by feb28) + Apr15 (apr20), ascending.
    expect(result).toHaveLength(2);
    expect(result[0].date).toEqual(feb28);
    expect(result[1].date).toEqual(apr20);
  });

  it("uses default monthsBack=3 and current date when omitted", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 5, 15)));
    selectImpl.mockReturnValueOnce(makeSelectChain([]));

    const result = await getRecentMonthlySnapshots(buildPlan(), USER_ID);

    expect(result).toEqual([]);
    // The rows are the only query: the plan read already refused a stranger.
    expect(selectImpl).toHaveBeenCalledTimes(1);
  });
});

// ---------- getProjectedStateForMonth ----------

describe("getProjectedStateForMonth", () => {
  beforeEach(() => {
    getPortfolioValueForUserMock.mockResolvedValue(0);
    getAutoInvestRateMock.mockResolvedValue(0);
  });

  it("returns the OPENING of the resolved period (previous period's close)", async () => {
    const plan = buildPlan({
      startMonth: new Date(Date.UTC(2026, 0, 1)),
    });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    const months = [
      buildProjectionMonth({ monthOffset: 0, savings: 100 }),
      buildProjectionMonth({ monthOffset: 1, savings: 200 }),
      buildProjectionMonth({ monthOffset: 2, savings: 300 }),
    ];
    projectPlanMock.mockReturnValueOnce({ months });

    // Target = March 2026 = offset 2 → its OPENING = the Feb close (idx 1).
    const result = await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 2, 15))
    );

    expect(result).not.toBeNull();
    expect(result?.savings).toBe(200);
  });

  it("F20: past the horizon it returns the LAST close, not the second to last", async () => {
    const plan = buildPlan({ startMonth: new Date(Date.UTC(2026, 0, 1)) });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    projectPlanMock.mockReturnValueOnce({
      months: [
        buildProjectionMonth({ monthOffset: 0, savings: 100 }),
        buildProjectionMonth({ monthOffset: 1, savings: 200 }),
        buildProjectionMonth({ monthOffset: 2, savings: 300 }),
      ],
    });
    // April = offset 3, one past the 3-period horizon: it used to return 200
    // (the second-to-last close) and stay frozen there forever.
    const result = await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 3, 15))
    );
    expect(result?.savings).toBe(300);
  });

  it("returns null when projection yields no months", async () => {
    const plan = buildPlan();
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    projectPlanMock.mockReturnValueOnce({ months: [] });

    const result = await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 4, 1))
    );

    expect(result).toBeNull();
  });

  it("synthesises a pre-baseline state when target precedes startMonth", async () => {
    const plan = buildPlan({
      startMonth: new Date(Date.UTC(2026, 5, 1)),
      initialSavings: "100",
      initialInvestments: "200",
      debts: [
        {
          id: "d1",
          initialBalance: "500",
        } as unknown as FinancePlanWithLines["debts"][number],
        {
          id: "d2",
          initialBalance: "300",
        } as unknown as FinancePlanWithLines["debts"][number],
      ],
    });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    projectPlanMock.mockReturnValueOnce({
      months: [buildProjectionMonth()],
    });

    // Target Jan 2026 sits BEFORE startMonth Jun 2026 → synthesised state.
    const result = await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 0, 15))
    );

    expect(result).not.toBeNull();
    expect(result?.monthOffset).toBe(-1);
    expect(result?.savings).toBe(100);
    expect(result?.investments).toBe(200);
    expect(result?.totalDebt).toBe(800);
    expect(result?.netWorth).toBe(100 + 200 - 800);
  });

  it("calibrates the plan with the latest confirmation (startMonth + balances)", async () => {
    const plan = buildPlan({
      startMonth: new Date(Date.UTC(2026, 0, 1)),
      initialSavings: "100",
      initialInvestments: "200",
      debts: [
        {
          id: "d1",
          initialBalance: "1000",
        } as unknown as FinancePlanWithLines["debts"][number],
      ],
    });

    // Confirmation rewrites baseline to Mar 2026 with new balances.
    const confirmation: ConfirmationWithDebts = {
      id: "conf-1",
      planId: PLAN_ID,
      confirmationMonth: "2026-03-01",
      confirmedSavings: "999.99",
      confirmedInvestments: "555.55",
      notes: null,
      confirmedAt: new Date(),
      debtConfirmations: [
        {
          id: "dc-1",
          confirmationId: "conf-1",
          debtId: "d1",
          confirmedBalance: "750.00",
          createdAt: new Date(),
        } as unknown as ConfirmationWithDebts["debtConfirmations"][number],
      ],
    } as unknown as ConfirmationWithDebts;
    getLatestConfirmationMock.mockResolvedValueOnce(confirmation);

    projectPlanMock.mockReturnValueOnce({
      months: [buildProjectionMonth({ monthOffset: 0 })],
    });

    await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 2, 15))
    );

    // The calibrated plan passed into projectPlan should reflect the
    // confirmation's month + balances.
    expect(projectPlanMock).toHaveBeenCalledOnce();
    const calibrated = projectPlanMock.mock.calls[0][0];
    expect(calibrated.startMonth).toEqual(new Date("2026-03-01"));
    expect(calibrated.initialSavings).toBe("999.99");
    expect(calibrated.initialInvestments).toBe("555.55");
    expect(calibrated.debts[0].initialBalance).toBe("750.00");
  });

  it("includes portfolio value when plan.includePortfolio=true", async () => {
    const plan = buildPlan({ includePortfolio: true });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    getPortfolioValueForUserMock.mockResolvedValueOnce(4321);
    projectPlanMock.mockReturnValueOnce({
      months: [buildProjectionMonth()],
    });

    await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 0, 1))
    );

    expect(getPortfolioValueForUserMock).toHaveBeenCalledWith(USER_ID);
    const opts = projectPlanMock.mock.calls[0][4];
    expect(opts.portfolioValue).toBe(4321);
  });

  it("skips portfolio lookup when plan.includePortfolio=false", async () => {
    const plan = buildPlan({ includePortfolio: false });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    projectPlanMock.mockReturnValueOnce({
      months: [buildProjectionMonth()],
    });

    await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 0, 1))
    );

    expect(getPortfolioValueForUserMock).not.toHaveBeenCalled();
    const opts = projectPlanMock.mock.calls[0][4];
    expect(opts.portfolioValue).toBe(0);
  });

  it("snaps the target date to the period anchor before resolving", async () => {
    const plan = buildPlan({
      startMonth: new Date(Date.UTC(2026, 0, 1)),
    });
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    const months = [
      buildProjectionMonth({ monthOffset: 0, savings: 100 }),
      buildProjectionMonth({ monthOffset: 1, savings: 200 }),
    ];
    projectPlanMock.mockReturnValueOnce({ months });

    // Mid-month February 2026 → period anchor Feb 1 → offset 1. The pre-fill
    // returns the OPENING of period 1 = period 0's close (idx 0 → 100).
    const result = await getProjectedStateForMonth(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 1, 27))
    );

    expect(result?.savings).toBe(100);
  });
});

// ---------- calibratePlan (pure) ----------

describe("calibratePlan", () => {
  const actualEngine = () =>
    vi.importActual<typeof import("@/lib/finance/projection")>("@/lib/finance/projection");
  const conf = (o: Partial<ConfirmationWithDebts>): ConfirmationWithDebts =>
    ({
      id: "c",
      planId: PLAN_ID,
      confirmationMonth: "2026-09-12",
      confirmedSavings: "8000",
      confirmedInvestments: "0",
      notes: null,
      source: "user",
      confirmedAt: new Date(),
      debtConfirmations: [],
      ...o,
    }) as unknown as ConfirmationWithDebts;
  const quarterly = {
    id: "ins",
    name: "Insurance",
    monthlyAmount: "600",
    kind: "recurring",
    dayOfMonth: 10,
    date: null,
    recurrenceType: "every_n_months",
    weekOfMonth: null,
    dayOfWeek: null,
    intervalMonths: 3,
    recurrenceStart: null,
  } as unknown as FinancePlanWithLines["expenses"][number];

  it("gives a copy's debts the balances confirmed on the main plan's, matched by key", () => {
    const debt = (id: string, debtKey: string | null, initialBalance: string) =>
      ({ id, debtKey, name: id, initialBalance, recurrenceType: "monthly_day", recurrenceStart: null }) as never;
    // The copy: the main plan's card under its own id, and a car the what-if adds.
    const copy = buildPlan({ id: OTHER_PLAN_ID, isMain: false, debts: [debt("copy-card", "card", "9000"), debt("car", null, "20000")] });
    const cal = calibratePlan(
      copy,
      conf({
        debtConfirmations: [
          { debtId: "card", debtKey: "card", confirmedBalance: "4200" },
          // Read off a line since deleted: matched by its key alone.
          { debtId: null, debtKey: "gone", confirmedBalance: "1" },
        ] as never,
      })
    );
    expect(cal.initialSavings).toBe("8000");
    expect(cal.debts.map((d) => [d.id, d.initialBalance])).toEqual([
      ["copy-card", "4200"],
      ["car", "20000"],
    ]);
  });

  it("projects across periods nobody confirmed: today carries every one since the last confirmation", async () => {
    const { projectStateAt } = await actualEngine();
    const line = (id: string, monthlyAmount: string, dayOfMonth: number) =>
      ({
        id, name: id, monthlyAmount, kind: "recurring", dayOfMonth, date: null,
        recurrenceType: "monthly_day", weekOfMonth: null, dayOfWeek: null,
        intervalMonths: null, recurrenceStart: null,
      }) as never;
    // Anchored on the 5th: confirmed on Sep 5 with $1,000, then the Sep and
    // Oct periods went by unconfirmed (no auto rows any more). Pay $3,000 on
    // the 25th, rent $1,000 on the 10th.
    const plan = buildPlan({
      confirmationDayOfMonth: 5,
      monthsAhead: 24,
      initialInvestments: "0",
      incomes: [line("pay", "3000", 25)],
      expenses: [line("rent", "1000", 10)],
    });
    const cal = calibratePlan(
      plan,
      conf({ confirmationMonth: "2026-09-05", confirmedSavings: "1000" })
    );
    const today = projectStateAt(
      cal,
      cal.incomes,
      cal.expenses,
      cal.debts,
      { asOf: cal.asOf },
      new Date(Date.UTC(2026, 10, 8))
    );
    // Sep 10 / Oct 10 rent, Sep 25 / Oct 25 pay — both skipped periods — and
    // nothing yet in the Nov 5 one by the 8th: 1,000 + 2 × (3,000 − 1,000).
    expect(today?.savings).toBeCloseTo(5000, 2);
  });

  it("F3: pins an every-N-months line to the ORIGINAL start month", async () => {
    const { projectPlan } = await actualEngine();
    const plan = buildPlan({ monthsAhead: 24, expenses: [quarterly] });
    const cal = calibratePlan(plan, conf({}));
    expect(cal.expenses[0].recurrenceStart).toBe("2026-01-01");
    const pr = projectPlan(cal, cal.incomes, cal.expenses, cal.debts, { asOf: cal.asOf });
    const hits = pr.months.filter((m) => m.expenses > 0).map((m) => m.date.toISOString().slice(0, 7));
    // Jan / Apr / Jul / Oct cadence, exactly what the calendar shows — not
    // Sep / Dec / Mar as when it followed the confirmation month.
    expect(hits.slice(0, 3)).toEqual(["2026-10", "2027-01", "2027-04"]);
  });

  it("F9: keeps the plan's own end date instead of sliding a horizon forward", () => {
    // 24 periods from Jan 2026 end with Dec 2027; confirmed in Sep 2026.
    const cal = calibratePlan(buildPlan({ monthsAhead: 24 }), conf({}));
    expect(cal.startMonth).toEqual(new Date(Date.UTC(2026, 8, 1)));
    expect(cal.monthsAhead).toBe(16); // Sep 2026 … Dec 2027
  });

  it("F2: a user confirmation is as of its day; an auto row is an opening", () => {
    const user = calibratePlan(buildPlan(), conf({}));
    expect(user.asOf).toEqual(new Date(Date.UTC(2026, 8, 12)));
    expect(user.initialSavings).toBe("8000");
    const auto = calibratePlan(buildPlan(), conf({ confirmationMonth: "2026-09-01", source: "auto" }));
    expect(auto.asOf).toEqual(new Date(Date.UTC(2026, 7, 31))); // nothing in Sep applied yet
  });

  it("F26: a row keyed under an OLD anchor still calibrates the period containing it", () => {
    const cal = calibratePlan(
      buildPlan({ confirmationDayOfMonth: 15 }),
      conf({ confirmationMonth: "2026-05-01" })
    );
    expect(cal.startMonth).toEqual(new Date(Date.UTC(2026, 3, 15)));
    expect(cal.asOf).toEqual(new Date(Date.UTC(2026, 4, 1)));
  });

  it("with no confirmation: as of the creation day in the reader's zone, or a base plan's", () => {
    // Created 2026-09-29 23:30 UTC = Sep 30 in Madrid.
    const plan = buildPlan({ createdAt: new Date(Date.UTC(2026, 8, 29, 23, 30)) } as never);
    expect(calibratePlan(plan, null, { timeZone: "Europe/Madrid" }).asOf).toEqual(
      new Date(Date.UTC(2026, 8, 30))
    );
    expect(calibratePlan(plan, null).asOf).toEqual(new Date(Date.UTC(2026, 8, 29)));
    const fallback = new Date(Date.UTC(2026, 0, 3));
    expect(calibratePlan(plan, null, { asOfFallback: fallback }).asOf).toEqual(fallback);
  });
});

describe("balances_as_of: opening balances re-dated on edit", () => {
  const actualEngine = () =>
    vi.importActual<typeof import("@/lib/finance/projection")>("@/lib/finance/projection");
  const conf = (day: string): ConfirmationWithDebts =>
    ({
      id: "conf-1",
      planId: PLAN_ID,
      confirmationMonth: day,
      confirmedSavings: "8000",
      confirmedInvestments: "0",
      notes: null,
      source: "user",
      confirmedAt: new Date(),
      debtConfirmations: [],
    }) as unknown as ConfirmationWithDebts;
  const salary = {
    id: "sal",
    name: "Salary",
    monthlyAmount: "1000",
    kind: "recurring",
    dayOfMonth: 10,
    date: null,
    recurrenceType: "monthly_day",
    weekOfMonth: null,
    dayOfWeek: null,
    intervalMonths: null,
    recurrenceStart: null,
    startDate: null,
    endDate: null,
  } as unknown as FinancePlanWithLines["incomes"][number];

  it("a plan statement newer than the latest confirmation wins, from the period it falls in", () => {
    const plan = buildPlan({ monthsAhead: 24, balancesAsOf: "2026-09-20" } as never);
    const cal = calibratePlan(plan, conf("2026-09-12"));
    expect(cal.baselineSource).toBe("plan");
    expect(cal.asOf).toEqual(new Date(Date.UTC(2026, 8, 20)));
    expect(cal.initialSavings).toBe("1000");
    expect(cal.startMonth).toEqual(new Date(Date.UTC(2026, 8, 1)));
    expect(cal.monthsAhead).toBe(16); // the end date (Dec 2027) is kept
  });

  it("a confirmation on the same day or later wins", () => {
    const tie = calibratePlan(buildPlan({ balancesAsOf: "2026-09-12" } as never), conf("2026-09-12"));
    expect(tie.baselineSource).toBe("confirmation");
    expect(tie.initialSavings).toBe("8000");
    const older = calibratePlan(buildPlan({ balancesAsOf: "2026-08-02" } as never), conf("2026-09-12"));
    expect(older.baselineSource).toBe("confirmation");
  });

  it("the stated day, not the creation day, is the as-of of an unconfirmed plan", () => {
    const plan = buildPlan({
      createdAt: new Date(Date.UTC(2026, 0, 3)),
      balancesAsOf: "2026-01-20",
    } as never);
    const cal = calibratePlan(plan, null);
    expect(cal.asOf).toEqual(new Date(Date.UTC(2026, 0, 20)));
    expect(cal.startMonth).toEqual(new Date(Date.UTC(2026, 0, 1))); // still period 0: no rebase
  });

  it("the projection does not replay flows dated on/before the new as-of", async () => {
    const { projectPlan } = await actualEngine();
    const run = (balancesAsOf: string): number[] => {
      const cal = calibratePlan(
        buildPlan({ monthsAhead: 12, incomes: [salary], balancesAsOf } as never),
        null
      );
      const pr = projectPlan(cal, cal.incomes, cal.expenses, cal.debts, { asOf: cal.asOf });
      const first = pr.months[0];
      return [first.preAsOfCashFlow, first.savings];
    };
    // Stated Sep 20: September's salary (the 10th) is already in the
    // balances — it is reported for the period but not applied again.
    expect(run("2026-09-20")).toEqual([1000, 1000]);
    // Stated Sep 5: the salary on the 10th is still to come.
    expect(run("2026-09-05")).toEqual([0, 2000]);
  });

  it("restateOpeningBalances: a no-op edit restates nothing (so nothing is re-dated)", async () => {
    // Nothing sent, or a debt balance as stored: decided without projecting.
    const plan = buildPlan({
      incomes: [salary],
      debts: [{ id: "d1", name: "Card", initialBalance: "300" }],
    } as never);
    const r = await restateOpeningBalances(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 8, 30)),
      { debts: { d1: "300.00" }, addedDebtBalance: "0" }
    );
    expect(r).toBeNull();
    expect(getLatestConfirmationMock).not.toHaveBeenCalled();
  });

  it("restateOpeningBalances: an edit re-dates the whole set to today and rolls the rest forward", async () => {
    getLatestConfirmationMock.mockResolvedValueOnce(null);
    getAutoInvestRateMock.mockResolvedValue(0);
    const plan = buildPlan({
      incomes: [salary],
      balancesAsOf: "2026-01-01",
      createdAt: new Date(Date.UTC(2026, 0, 1)),
    } as never);
    const r = await restateOpeningBalances(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 8, 30)),
      { investments: "900" }
    );
    expect(r?.balancesAsOf).toBe("2026-09-30");
    expect(r?.initialInvestments).toBe("900.00");
    // Savings roll forward: 1000 + nine salaries (Jan 10 … Sep 10).
    expect(r?.initialSavings).toBe("10000.00");
    expect(r?.syncConfirmationId).toBeNull();
  });

  it("restateOpeningBalances: a confirmation made the same day is synced", async () => {
    getLatestConfirmationMock.mockResolvedValueOnce(conf("2026-09-30"));
    getAutoInvestRateMock.mockResolvedValue(0);
    const r = await restateOpeningBalances(
      buildPlan(),
      USER_ID,
      new Date(Date.UTC(2026, 8, 30)),
      { savings: "7000" }
    );
    expect(r?.initialSavings).toBe("7000.00");
    expect(r?.syncConfirmationId).toBe("conf-1");
  });
});

describe("restateOpeningBalances: an edit of one figure leaves the others where the plan has them", () => {
  // The review's scenario: stated 1000 on Aug 1, confirmed 5000 on Oct 1;
  // on Oct 16 the user changes ONLY the investments. Savings must stay at
  // 5000 (where the plan has them today), not fall back to the stale 1000.
  const today = new Date(Date.UTC(2026, 9, 16));
  const plan = () =>
    buildPlan({
      initialSavings: "1000",
      initialInvestments: "0",
      balancesAsOf: "2026-08-01",
      monthsAhead: 24,
    } as never);
  const confirmedOct1 = {
    id: "conf-oct",
    planId: PLAN_ID,
    confirmationMonth: "2026-10-01",
    confirmedSavings: "5000",
    confirmedInvestments: "0",
    notes: null,
    source: "user",
    confirmedAt: new Date(),
    debtConfirmations: [],
  } as unknown as ConfirmationWithDebts;

  beforeEach(async () => {
    const { projectPlan } = await vi.importActual<typeof import("@/lib/finance/projection")>(
      "@/lib/finance/projection"
    );
    projectPlanMock.mockImplementation(projectPlan);
    getLatestConfirmationMock.mockResolvedValue(confirmedOct1);
    getAutoInvestRateMock.mockResolvedValue(0);
  });

  it("changing investments alone rolls savings forward from the confirmation", async () => {
    const r = await restateOpeningBalances(plan(), USER_ID, today, { investments: "200" });
    expect(r).toMatchObject({
      initialSavings: "5000.00",
      initialInvestments: "200.00",
      balancesAsOf: "2026-10-16",
    });
  });

  it("a figure equal to where the plan stands today is not an edit (it is what rolling forward gives)", async () => {
    const r = await restateOpeningBalances(plan(), USER_ID, today, {
      savings: "5000.00",
      investments: "200",
    });
    expect(r?.initialSavings).toBe("5000.00");
    expect(r?.initialInvestments).toBe("200.00");
    // …and alone it changes nothing, so nothing is re-dated.
    await expect(
      restateOpeningBalances(plan(), USER_ID, today, { savings: "5000" })
    ).resolves.toBeNull();
  });

  it("typing the stale stored figure is a real edit: savings ARE 1000 today", async () => {
    // The form shows 5000 (today's position); 1000 is what the user typed.
    const r = await restateOpeningBalances(plan(), USER_ID, today, { savings: "1000" });
    expect(r?.initialSavings).toBe("1000.00");
    expect(r?.balancesAsOf).toBe("2026-10-16");
  });
});

describe("F20: no forecast recorded as history", () => {
  it("the cron writes no snapshot for a plan with confirmations off", async () => {
    selectImpl.mockReturnValueOnce(makeSelectChain([{ id: PLAN_ID, userId: USER_ID }]));
    getPlanWithLinesMock.mockResolvedValueOnce(buildPlan({ confirmationDayOfMonth: 0 }));
    const result = await createDailyFinanceSnapshots(new Date(Date.UTC(2026, 4, 10)));
    expect(result.snapshotsCreated).toBe(0);
    expect(insertImpl).not.toHaveBeenCalled();
    expect(projectPlanMock).not.toHaveBeenCalled();
  });
});

describe("loadPlanOverviews: batched, same figures as the per-plan path", () => {
  // The list and compare pages project every plan. Each one used to cost an
  // ownership query, two for its latest confirmation, one for its
  // auto-invest rate and one for its history — on top of the batched
  // `listUserPlansWithLines` it was handed.
  const actualEngine = () =>
    vi.importActual<typeof import("@/lib/finance/projection")>("@/lib/finance/projection");
  const B_ID = "44444444-4444-4444-8444-444444444444";
  const today = new Date(Date.UTC(2026, 9, 16));
  const salary = {
    id: "sal",
    name: "Salary",
    monthlyAmount: "1000",
    kind: "recurring",
    dayOfMonth: 10,
    date: null,
    recurrenceType: "monthly_day",
    weekOfMonth: null,
    dayOfWeek: null,
    intervalMonths: null,
    recurrenceStart: null,
    startDate: null,
    endDate: null,
  } as unknown as FinancePlanWithLines["incomes"][number];
  const planA = buildPlan({
    monthsAhead: 24,
    incomes: [salary],
    autoInvestPercent: "0.5",
    autoInvestMethodId: "m1",
    balancesAsOf: "2026-01-01",
  } as never);
  const planB = buildPlan({
    id: B_ID,
    monthsAhead: 24,
    incomes: [salary],
    confirmationDayOfMonth: 5,
    balancesAsOf: "2026-03-15",
  } as never);
  // A legacy scenario of B (no balances_as_of): opens on B's as-of day.
  const scenario = buildPlan({
    id: OTHER_PLAN_ID,
    monthsAhead: 24,
    incomes: [salary],
    basedOnPlanId: B_ID,
    balancesAsOf: null,
    createdAt: new Date(Date.UTC(2026, 6, 1)),
  } as never);
  const plans = [planA, planB, scenario];
  const confA = {
    id: "conf-a",
    planId: PLAN_ID,
    confirmationMonth: "2026-10-01",
    confirmedSavings: "5000",
    confirmedInvestments: "100",
    notes: null,
    source: "user",
    confirmedAt: new Date(),
    debtConfirmations: [],
  } as unknown as ConfirmationWithDebts;
  const snap = (planId: string, date: Date, savings: string) => ({
    planId,
    date,
    savings,
    investments: "0",
    totalDebt: "0",
    netWorth: savings,
  });
  const historyRows = [
    snap(PLAN_ID, new Date(Date.UTC(2026, 8, 20)), "4000"),
    snap(B_ID, new Date(Date.UTC(2026, 8, 6)), "3000"),
    snap(PLAN_ID, new Date(Date.UTC(2026, 8, 2)), "3900"),
    snap(B_ID, new Date(Date.UTC(2026, 7, 4)), "2000"),
  ];
  // History is the user's: every plan reads all of it.
  const userRows = () =>
    historyRows
      .map((r) => ({
        date: r.date,
        savings: r.savings,
        investments: r.investments,
        totalDebt: r.totalDebt,
        netWorth: r.netWorth,
      }));

  it("costs one history query however many plans, and matches loadCalibratedView + getRecentMonthlySnapshots", async () => {
    const { projectPlan } = await actualEngine();
    projectPlanMock.mockImplementation(projectPlan);

    // The per-plan path, as the plan page runs it. The confirmation is the
    // user's, so every plan calibrates from it.
    getLatestConfirmationMock.mockImplementation(async () => confA);
    getAutoInvestRateMock.mockImplementation(async (p: { autoInvestMethodId: string | null }) =>
      p.autoInvestMethodId === "m1" ? 0.005 : 0
    );
    const expected = [];
    for (const plan of plans) {
      const base = plans.find((p) => p.id === plan.basedOnPlanId);
      const asOfFallback = base ? calibratePlan(base, null, { timeZone: "UTC" }).asOf ?? null : null;
      const view = await loadCalibratedView(plan, USER_ID, today, { timeZone: "UTC", asOfFallback });
      selectImpl.mockReturnValueOnce(makeSelectChain(userRows()));
      const history = await getRecentMonthlySnapshots(
        plan,
        USER_ID,
        6,
        today,
        plan.confirmationDayOfMonth
      );
      const anchor = plan.confirmationDayOfMonth;
      expected.push({
        plan,
        projection: view.projection,
        today: view.today,
        timeline: alignTimelineToday(
          buildPlanTimeline(
            history,
            view.projection,
            today,
            anchor,
            view.baseline.baselineSource === "plan" ? view.projection : null
          ),
          view.today,
          anchor
        ),
        summary: {
          monthsToDebtFree: debtFreeMonthsFromNow(view.projection, today),
          debtFreeDate: view.projection.debtFreeDate,
          hadDebt: view.projection.hadDebt,
          endingNetWorth: view.projection.endingNetWorth,
          endingDebt: view.projection.endingDebt,
          debtPaidDown: debtPaidDown(
            alignTimelineToday(
              buildPlanTimeline(
                history,
                view.projection,
                today,
                anchor,
                view.baseline.baselineSource === "plan" ? view.projection : null
              ),
              view.today,
              anchor
            ),
            plan.debts.reduce((sum, d) => sum + Number(d.initialBalance), 0)
          ),
          endDate: view.projection.months.at(-1)?.date ?? null,
        },
      });
    }
    getLatestConfirmationMock.mockClear();
    getAutoInvestRateMock.mockClear();
    selectImpl.mockReset();

    // The batched path.
    getLatestConfirmationMock.mockResolvedValueOnce(confA);
    getAutoInvestRatesMock.mockResolvedValueOnce(new Map([["m1", 0.005]]));
    selectImpl.mockReturnValueOnce(makeSelectChain(historyRows));

    const overviews = await loadPlanOverviews(plans, USER_ID, today, "UTC");

    expect(overviews).toEqual(expected);
    expect(getLatestConfirmationMock).toHaveBeenCalledTimes(1);
    expect(getLatestConfirmationMock).toHaveBeenCalledWith(USER_ID);
    expect(getAutoInvestRatesMock).toHaveBeenCalledWith(["m1"]);
    expect(getAutoInvestRateMock).not.toHaveBeenCalled();
    // One history query for every plan, and no ownership round trip.
    expect(selectImpl).toHaveBeenCalledTimes(1);
    // One past for every plan: the user's, bucketed by each plan's own anchor.
    for (const o of overviews) expect(o.timeline.todayIndex).toBeGreaterThan(0);
  });

  it("refuses a plan that isn't the caller's without querying anything", async () => {
    await expect(
      loadPlanOverviews([buildPlan({ userId: "someone-else" } as never)], USER_ID, today, "UTC")
    ).rejects.toThrow("Plan not found");
    expect(selectImpl).not.toHaveBeenCalled();
    expect(getLatestConfirmationMock).not.toHaveBeenCalled();
  });

  it("no plans, no queries", async () => {
    await expect(loadPlanOverviews([], USER_ID, today, "UTC")).resolves.toEqual([]);
    expect(selectImpl).not.toHaveBeenCalled();
    expect(getLatestConfirmationMock).not.toHaveBeenCalled();
    expect(getAutoInvestRatesMock).not.toHaveBeenCalled();
  });
});

describe("movesOn", () => {
  const plan = {
    startMonth: new Date(Date.UTC(2026, 0, 1)),
    incomes: [
      { id: "i", name: "Pay", monthlyAmount: "3000", kind: "recurring", dayOfMonth: 1, recurrenceType: "monthly_day" },
    ],
    expenses: [],
    debts: [],
    overrides: [],
  } as unknown as Parameters<typeof movesOn>[0];

  it("is true on a day money lands and false on a quiet one", () => {
    expect(movesOn(plan, new Date(Date.UTC(2026, 10, 1)))).toBe(true);
    expect(movesOn(plan, new Date(Date.UTC(2026, 10, 2)))).toBe(false);
  });
});
