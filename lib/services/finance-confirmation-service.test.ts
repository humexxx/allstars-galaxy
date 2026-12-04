import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

// The service exercises three db shapes:
//   - chainable selects: db.select().from().where()[.orderBy().limit()]
//   - chainable insert (in saveConfirmation's tx) with onConflictDoUpdate +
//     returning
//   - db.transaction(cb) which is invoked with a `tx` that mirrors the same
//     surface as `db` for insert / delete.
// We expose mutable mocks per chain so individual tests can stub responses and
// then assert on the call args.

const selectImpl = vi.fn();
const selectDistinctOnImpl = vi.fn();
const insertImpl = vi.fn();
const deleteImpl = vi.fn();
const txInsertImpl = vi.fn();
const txDeleteImpl = vi.fn();
const txUpdateImpl = vi.fn(() => {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  chain.set = vi.fn().mockReturnValue(chain);
  chain.where = vi.fn().mockResolvedValue(undefined);
  return chain;
});

vi.mock("@/db", () => ({
  db: {
    select: (...args: unknown[]) => selectImpl(...args),
    selectDistinctOn: (...args: unknown[]) => selectDistinctOnImpl(...args),
    insert: (...args: unknown[]) => insertImpl(...args),
    delete: (...args: unknown[]) => deleteImpl(...args),
    transaction: (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        insert: (...args: unknown[]) => txInsertImpl(...args),
        delete: (...args: unknown[]) => txDeleteImpl(...args),
        update: () => txUpdateImpl(),
      }),
  },
}));

// Dependencies pulled in by the service. We stub them at the import boundary
// so we never execute the real projection / snapshot machinery.
const getProjectedStateForMonthMock = vi.fn();
const getProjectedStateOnDayMock = vi.fn();
const createConfirmationSnapshotMock = vi.fn();
vi.mock("./finance-snapshot-service", () => ({
  getProjectedStateForMonth: (...args: unknown[]) =>
    getProjectedStateForMonthMock(...args),
  getProjectedStateOnDay: (...args: unknown[]) => getProjectedStateOnDayMock(...args),
  createConfirmationSnapshot: (...args: unknown[]) =>
    createConfirmationSnapshotMock(...args),
}));

// The user's main plan is the one under test.
vi.mock("./finance-history", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./finance-history")>()),
  historyOwner: vi.fn(async (userId: string) => ({ userId, mainPlanId: PLAN_ID })),
}));

import {
  autoConfirmSkippedPeriods,
  getConfirmationStatus,
  getLatestConfirmation,
  saveConfirmation,
} from "./finance-confirmation-service";
import type {
  FinancePlanConfirmation,
  FinancePlanDebtConfirmation,
  FinancePlanWithLines,
  ProjectionMonth,
  TodayState,
} from "@/types/finance";

const PLAN_ID = vi.hoisted(() => "11111111-1111-1111-1111-111111111111");
const USER_ID = "22222222-2222-2222-2222-222222222222";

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
    initialSavings: "0",
    monthlySavingsRate: "0",
    includePortfolio: false,
    surplusToDebtsPercent: "0",
    debtStrategy: "avalanche",
    confirmationDayOfMonth: 1,
    autoInvestPercent: "0",
    autoInvestMethodId: null,
    initialInvestments: "0",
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

function buildProjectionMonth(): ProjectionMonth {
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
  };
}

function buildTodayState(): TodayState {
  return {
    status: "in-range",
    date: new Date(Date.UTC(2026, 4, 12)),
    periodIndex: 4,
    periodStart: new Date(Date.UTC(2026, 4, 1)),
    savings: 12000,
    investments: 5000,
    portfolioValue: 0,
    totalDebt: 0,
    receivables: 0,
    netWorth: 17000,
    debts: [],
  };
}

// Build a Drizzle-style select chain that is also a thenable. Every builder
// method returns the same object; awaiting at ANY point resolves with `rows`.
// This lets one helper cover both `.from().where()` and
// `.from().where().orderBy().limit()` shapes.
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

function buildConfirmation(
  overrides: Partial<FinancePlanConfirmation> = {}
): FinancePlanConfirmation {
  const base = {
    id: "conf-1",
    planId: PLAN_ID,
    confirmationMonth: "2026-05-01",
    confirmedSavings: "12345.67",
    confirmedInvestments: "9876.54",
    notes: null,
    confirmedAt: new Date(),
    ...overrides,
  };
  return base as unknown as FinancePlanConfirmation;
}

function buildDebtConfirmation(
  overrides: Partial<FinancePlanDebtConfirmation> = {}
): FinancePlanDebtConfirmation {
  const base = {
    id: "debt-conf-1",
    confirmationId: "conf-1",
    debtId: "debt-1",
    confirmedBalance: "1000.00",
    createdAt: new Date(),
    ...overrides,
  };
  return base as unknown as FinancePlanDebtConfirmation;
}

beforeEach(() => {
  // A read nobody queued rows for finds none. `getLatestConfirmation` names
  // its debt rows' confirmation by a subquery, which is a select of its own.
  selectImpl.mockImplementation(() => makeSelectChain([]));
});

afterEach(() => {
  // Reset both call history AND any queued mockReturnValueOnce / mockResolvedValueOnce
  // values so leftover queue entries from one test don't bleed into the next.
  selectImpl.mockReset();
  selectDistinctOnImpl.mockReset();
  insertImpl.mockReset();
  deleteImpl.mockReset();
  txInsertImpl.mockReset();
  txDeleteImpl.mockReset();
  getProjectedStateForMonthMock.mockReset();
  getProjectedStateOnDayMock.mockReset();
  createConfirmationSnapshotMock.mockReset();
  vi.useRealTimers();
});

// ---------- getLatestConfirmation ----------

describe("getLatestConfirmation", () => {
  it("returns null when there is no prior confirmation", async () => {
    const first = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(first);

    const result = await getLatestConfirmation(USER_ID);

    expect(result).toBeNull();
    expect(first.from).toHaveBeenCalledOnce();
    expect(first.where).toHaveBeenCalledOnce();
    expect(first.orderBy).toHaveBeenCalledOnce();
    expect(first.limit).toHaveBeenCalledWith(1);
  });

  it("returns the latest row merged with its per-debt confirmations", async () => {
    const latest = buildConfirmation();
    const debtRows = [
      buildDebtConfirmation({ id: "dc-1", debtId: "debt-A" }),
      buildDebtConfirmation({ id: "dc-2", debtId: "debt-B" }),
    ];

    // In the order the service asks: the latest row, then its debt rows.
    const first = makeSelectChain([latest]);
    const second = makeSelectChain(debtRows);

    selectImpl.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const result = await getLatestConfirmation(USER_ID);

    expect(result).not.toBeNull();
    expect(result?.id).toBe(latest.id);
    expect(result?.debtConfirmations).toHaveLength(2);
    expect(result?.debtConfirmations[0].debtId).toBe("debt-A");
  });

  it("asks for the debt rows without waiting for the latest row's id", async () => {
    // The first read never answers: the second must already be on its way.
    const pending = { ...makeSelectChain([]), then: () => new Promise(() => undefined) };
    pending.from.mockReturnValue(pending);
    pending.where.mockReturnValue(pending);
    pending.orderBy.mockReturnValue(pending);
    pending.limit.mockReturnValue(pending);
    const debts = makeSelectChain([]);
    const newest = makeSelectChain([]);
    selectImpl
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(debts)
      .mockReturnValueOnce(newest);

    void getLatestConfirmation(USER_ID);
    await vi.waitFor(() => expect(debts.where).toHaveBeenCalledOnce());

    // The confirmation is named by a subquery: the user's newest, one row.
    expect(newest.orderBy).toHaveBeenCalledOnce();
    expect(newest.limit).toHaveBeenCalledWith(1);
  });
});

describe("getConfirmationStatus", () => {
  beforeEach(() => {
    getProjectedStateOnDayMock.mockResolvedValue(buildTodayState());
  });

  it("returns isDue=false immediately when confirmationDayOfMonth=0 (disabled)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 4, 15)));
    const plan = buildPlan({ confirmationDayOfMonth: 0 });

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.isDue).toBe(false);
    expect(status.projectedState).toBeNull();
    expect(status.existingConfirmation).toBeNull();
    expect(status.monthAnchor).toBe("2026-05-01");
    // No DB or projection call when the feature is off.
    expect(selectImpl).not.toHaveBeenCalled();
    expect(getProjectedStateOnDayMock).not.toHaveBeenCalled();
  });

  it("flags isDue=true on the configured day when no confirmation exists yet", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 4, 1)));
    const plan = buildPlan({ confirmationDayOfMonth: 1 });

    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.isDue).toBe(true);
    expect(status.existingConfirmation).toBeNull();
    expect(status.monthAnchor).toBe("2026-05-01");
    expect(status.projectedState).not.toBeNull();
    // Pre-fill = the projected position ON today (what a confirmation
    // records), so a blind Save doesn't move the baseline.
    expect(getProjectedStateOnDayMock).toHaveBeenCalledOnce();
    expect(getProjectedStateOnDayMock.mock.calls[0][2]).toEqual(new Date(Date.UTC(2026, 4, 1)));
  });

  it("keeps firing on days AFTER the configured day until a confirmation exists", async () => {
    // The `>=` semantics: from the configured day through month-end, the
    // prompt keeps asking until the user actually fills it in. The per-day
    // localStorage dismiss key in confirmation-prompt.tsx is what suppresses
    // re-shows within a single calendar day.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 4, 5))); // May 5, day 4 past anchor
    const plan = buildPlan({ confirmationDayOfMonth: 1 });

    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.isDue).toBe(true);
  });

  it("clamps to the last day of the month when the configured day exceeds it", async () => {
    // confirmationDayOfMonth=31, February only has 28/29 days. The strict
    // check would never fire — but the clamp treats day-of-month >
    // lastDayOfMonth as "the last day".
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 1, 28))); // Feb 28 2026 (last day, non-leap)
    const plan = buildPlan({ confirmationDayOfMonth: 31 });

    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.isDue).toBe(true);
  });

  it("returns isDue=false when the user already confirmed this month", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 4, 20)));
    const plan = buildPlan({ confirmationDayOfMonth: 1 });

    const existing = buildConfirmation({ confirmationMonth: "2026-05-01" });
    const chain = makeSelectChain([existing]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.isDue).toBe(false);
    expect(status.existingConfirmation).not.toBeNull();
    expect(status.existingConfirmation?.id).toBe(existing.id);
    expect(status.monthAnchor).toBe("2026-05-01");
  });

  it("buckets May 10 (day=25 anchor) into the PREVIOUS period anchor", async () => {
    // Period semantics: with anchor day 25, May 10 belongs to the period
    // Apr 25 → May 24. The dialog should still prompt (period reached),
    // and the bucket key is the period's anchor (Apr 25).
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 4, 10))); // May 10
    const plan = buildPlan({ confirmationDayOfMonth: 25 });

    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date());

    expect(status.monthAnchor).toBe("2026-04-25");
    expect(status.isDue).toBe(true);
  });

  it("respects the explicit `today` parameter over the system clock", async () => {
    // System clock is far in the future; the explicit `today` must win.
    // With anchor day 15 and today=Mar 15 2026, the period anchor is Mar 15
    // (today is exactly on the anchor — current period starts today).
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2099, 0, 1)));
    const plan = buildPlan({ confirmationDayOfMonth: 15 });

    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 2, 15))
    );

    expect(status.monthAnchor).toBe("2026-03-15");
    expect(status.isDue).toBe(true);
  });

  it("F26: a confirmation saved under an OLD anchor day still counts for its period", async () => {
    // Confirmed on May 1 while the anchor was day 1; the anchor is now 15.
    // May 1 lies in the Apr 15 – May 14 period, so on May 10 nothing is due
    // (the exact-key match used to miss it and prompt again beside it).
    const plan = buildPlan({ confirmationDayOfMonth: 15 });
    selectImpl.mockReturnValueOnce(
      makeSelectChain([buildConfirmation({ confirmationMonth: "2026-05-01" })])
    );
    const status = await getConfirmationStatus(plan, USER_ID, new Date(Date.UTC(2026, 4, 10)));
    expect(status.monthAnchor).toBe("2026-04-15");
    expect(status.isDue).toBe(false);
    expect(status.existingConfirmation?.confirmationMonth).toBe("2026-05-01");
  });

  it("a confirmation from an earlier period doesn't count for this one", async () => {
    // The database is asked for the period's days only (Apr 15 – May 14, both
    // inclusive), newest first, one row — so Apr 14 never comes back.
    const plan = buildPlan({ confirmationDayOfMonth: 15 });
    const chain = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(chain);

    const status = await getConfirmationStatus(plan, USER_ID, new Date(Date.UTC(2026, 4, 10)));

    expect(status.isDue).toBe(true);
    const where = new PgDialect().sqlToQuery(chain.where.mock.calls[0][0] as SQL);
    expect(where.sql).toContain('"finance_plan_confirmations"."confirmation_month" >= ');
    expect(where.sql).toContain('"finance_plan_confirmations"."confirmation_month" <= ');
    expect(where.params.slice(-2)).toEqual(["2026-04-15", "2026-05-14"]);
    expect(chain.orderBy).toHaveBeenCalledOnce();
    expect(chain.limit).toHaveBeenCalledWith(1);
  });
});

// ---------- saveConfirmation ----------

describe("only the main plan records reality", () => {
  it("never asks a what-if plan for a confirmation", async () => {
    const status = await getConfirmationStatus(buildPlan({ isMain: false }), USER_ID, new Date(Date.UTC(2026, 4, 1)));
    expect(status.isDue).toBe(false);
    expect(selectImpl).not.toHaveBeenCalled();
  });

  it("refuses to confirm a what-if plan", async () => {
    selectImpl.mockReturnValueOnce(makeSelectChain([{ userId: USER_ID, isMain: false }]));
    await expect(
      saveConfirmation(USER_ID, { planId: PLAN_ID, confirmedSavings: "1.00", confirmedInvestments: "0.00", debtBalances: [] })
    ).rejects.toThrow("Only the main plan is confirmed");
    expect(txInsertImpl).not.toHaveBeenCalled();
  });

  it("never auto-confirms a what-if plan", async () => {
    await expect(
      autoConfirmSkippedPeriods(buildPlan({ isMain: false }), USER_ID, new Date(Date.UTC(2026, 6, 1)))
    ).resolves.toEqual({ confirmationsCreated: 0 });
    expect(selectImpl).not.toHaveBeenCalled();
  });
});

describe("saveConfirmation", () => {
  beforeEach(() => {
    createConfirmationSnapshotMock.mockResolvedValue(undefined);
  });

  function mockOwnershipOk() {
    // ensurePlanOwnership runs db.select().from().where() and expects the
    // row's userId to match.
    const ownership = makeSelectChain([{ userId: USER_ID, isMain: true }]);
    selectImpl.mockReturnValueOnce(ownership);
    return ownership;
  }

  function mockOwnershipMissing() {
    const ownership = makeSelectChain([]);
    selectImpl.mockReturnValueOnce(ownership);
    return ownership;
  }

  function mockTxInsertConfirmation(row: FinancePlanConfirmation) {
    // tx.insert(financePlanConfirmations).values(...).onConflictDoUpdate(...).returning()
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    chain.values = vi.fn().mockReturnValue(chain);
    chain.onConflictDoUpdate = vi.fn().mockReturnValue(chain);
    chain.returning = vi.fn().mockResolvedValue([row]);
    return chain;
  }

  function mockTxDelete() {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    chain.where = vi.fn().mockResolvedValue(undefined);
    return chain;
  }

  function mockTxInsertDebts() {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    chain.values = vi.fn().mockResolvedValue(undefined);
    return chain;
  }

  /** The debt-id check: db.select().from().where() over the plan's own debts. */
  function mockPlanDebts(ids: string[]) {
    const chain = makeSelectChain(ids.map((id) => ({ id })));
    selectImpl.mockReturnValueOnce(chain);
    return chain;
  }

  it("refuses a debt id that belongs to another plan", async () => {
    mockOwnershipOk();
    mockPlanDebts(["debt-A"]); // debt-B is not this plan's

    await expect(
      saveConfirmation(USER_ID, {
        planId: PLAN_ID,
        confirmedSavings: "1.00",
        confirmedInvestments: "0.00",
        debtBalances: [
          { debtId: "debt-A", confirmedBalance: "1.00" },
          { debtId: "debt-B", confirmedBalance: "1.00" },
        ],
      })
    ).rejects.toThrow("Debt not found");
    expect(txInsertImpl).not.toHaveBeenCalled();
  });

  it("inserts a new confirmation and any per-debt rows inside the transaction", async () => {
    mockOwnershipOk();
    mockPlanDebts(["debt-A", "debt-B"]);
    const row = buildConfirmation({ id: "new-conf" });

    const insertConfChain = mockTxInsertConfirmation(row);
    const deleteDebtsChain = mockTxDelete();
    const insertDebtsChain = mockTxInsertDebts();

    txInsertImpl
      .mockReturnValueOnce(insertConfChain) // confirmations insert
      .mockReturnValueOnce(insertDebtsChain); // debt confirmations insert
    txDeleteImpl.mockReturnValueOnce(deleteDebtsChain);

    const today = new Date(Date.UTC(2026, 4, 12));
    const result = await saveConfirmation(
      USER_ID,
      {
        planId: PLAN_ID,
        confirmedSavings: "5000.00",
        confirmedInvestments: "2500.00",
        notes: "May check-in",
        debtBalances: [
          { debtId: "debt-A", confirmedBalance: "1234.56" },
          { debtId: "debt-B", confirmedBalance: "0.00" },
        ],
      },
      today
    );

    expect(result).toEqual(row);

    // Confirmation upsert called with normalised payload + month anchor.
    expect(txInsertImpl).toHaveBeenCalledTimes(2);
    const valuesArg = insertConfChain.values.mock.calls[0][0];
    // Keyed by the DAY the balances were read on (the plan's new as-of day),
    // not the period start: anything dated on/before May 12 is in them.
    expect(valuesArg).toMatchObject({
      planId: PLAN_ID,
      confirmationMonth: "2026-05-12",
      confirmedSavings: "5000.00",
      confirmedInvestments: "2500.00",
      notes: "May check-in",
    });
    expect(insertConfChain.onConflictDoUpdate).toHaveBeenCalledOnce();
    expect(insertConfChain.returning).toHaveBeenCalledOnce();

    // Prior debt confirmations cleared for this confirmation.
    expect(txDeleteImpl).toHaveBeenCalledTimes(1);
    expect(deleteDebtsChain.where).toHaveBeenCalledOnce();

    // Debt rows written with the parent confirmationId.
    const debtPayload = insertDebtsChain.values.mock.calls[0][0];
    expect(debtPayload).toHaveLength(2);
    expect(debtPayload[0]).toMatchObject({
      confirmationId: row.id,
      debtId: "debt-A",
      confirmedBalance: "1234.56",
    });

    // Snapshot side-effect ran after the txn (and didn't throw).
    // Stamped at "now" (later than the start of today), so it outranks any
    // cron snapshot written earlier the same day.
    expect(createConfirmationSnapshotMock).toHaveBeenCalledOnce();
    const [, , stamp] = createConfirmationSnapshotMock.mock.calls[0];
    expect(stamp.getTime()).toBeGreaterThanOrEqual(today.getTime());
  });

  it("updates the existing confirmation via onConflictDoUpdate", async () => {
    mockOwnershipOk();
    const row = buildConfirmation({ id: "existing-conf" });

    const insertConfChain = mockTxInsertConfirmation(row);
    const deleteDebtsChain = mockTxDelete();
    txInsertImpl.mockReturnValueOnce(insertConfChain);
    txDeleteImpl.mockReturnValueOnce(deleteDebtsChain);

    await saveConfirmation(
      USER_ID,
      {
        planId: PLAN_ID,
        confirmedSavings: "9000.00",
        confirmedInvestments: "100.00",
        notes: null,
        debtBalances: [], // No debts → no second insert call.
      },
      new Date(Date.UTC(2026, 4, 20))
    );

    // No debt-insert call because debtBalances was empty.
    expect(txInsertImpl).toHaveBeenCalledTimes(1);

    // The update branch is encoded in `onConflictDoUpdate`'s argument:
    // .set should mirror the latest values + a fresh confirmedAt.
    const conflictArg = insertConfChain.onConflictDoUpdate.mock.calls[0][0];
    expect(conflictArg.set).toMatchObject({
      confirmedSavings: "9000.00",
      confirmedInvestments: "100.00",
      notes: null,
    });
    expect(conflictArg.set.confirmedAt).toBeInstanceOf(Date);
    expect(conflictArg.target).toBeTruthy();
  });

  it("throws when the plan is not owned by the user", async () => {
    mockOwnershipMissing();

    await expect(
      saveConfirmation(
        USER_ID,
        {
          planId: PLAN_ID,
          confirmedSavings: "1",
          confirmedInvestments: "1",
          debtBalances: [],
        },
        new Date(Date.UTC(2026, 4, 1))
      )
    ).rejects.toThrow("Plan not found");

    // Nothing past ownership should have run.
    expect(txInsertImpl).not.toHaveBeenCalled();
    expect(createConfirmationSnapshotMock).not.toHaveBeenCalled();
  });

  it("still returns the confirmation even when the snapshot side-effect throws", async () => {
    mockOwnershipOk();
    const row = buildConfirmation({ id: "conf-snap-fail" });

    const insertConfChain = mockTxInsertConfirmation(row);
    const deleteDebtsChain = mockTxDelete();
    txInsertImpl.mockReturnValueOnce(insertConfChain);
    txDeleteImpl.mockReturnValueOnce(deleteDebtsChain);

    createConfirmationSnapshotMock.mockRejectedValueOnce(new Error("boom"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await saveConfirmation(
      USER_ID,
      {
        planId: PLAN_ID,
        confirmedSavings: "1",
        confirmedInvestments: "1",
        debtBalances: [],
      },
      new Date(Date.UTC(2026, 4, 1))
    );

    expect(result).toEqual(row);
    expect(errSpy).toHaveBeenCalledOnce();
    errSpy.mockRestore();
  });
});

// ---------- autoConfirmSkippedPeriods ----------

describe("autoConfirmSkippedPeriods", () => {
  // tx.insert(confirmations).values(...).onConflictDoNothing(...).returning()
  function mockTxInsertAuto(row: FinancePlanConfirmation | null) {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    chain.values = vi.fn().mockReturnValue(chain);
    chain.onConflictDoNothing = vi.fn().mockReturnValue(chain);
    chain.returning = vi.fn().mockResolvedValue(row ? [row] : []);
    return chain;
  }
  function mockTxInsertDebts() {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    chain.values = vi.fn().mockResolvedValue(undefined);
    return chain;
  }

  it("is a no-op when confirmationDayOfMonth=0 (feature disabled)", async () => {
    const plan = buildPlan({ confirmationDayOfMonth: 0 });

    const result = await autoConfirmSkippedPeriods(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 5, 15))
    );

    expect(result).toEqual({ confirmationsCreated: 0 });
    expect(selectImpl).not.toHaveBeenCalled();
    expect(txInsertImpl).not.toHaveBeenCalled();
  });

  it("does nothing when the latest confirmation IS the current period", async () => {
    const plan = buildPlan({ confirmationDayOfMonth: 1 });

    // #1 existing months, #2 latest confirmation, #3 its debt rows.
    selectImpl
      .mockReturnValueOnce(makeSelectChain([{ month: "2026-05-01" }]))
      .mockReturnValueOnce(
        makeSelectChain([buildConfirmation({ confirmationMonth: "2026-05-01" })])
      )
      .mockReturnValueOnce(makeSelectChain([]));

    const result = await autoConfirmSkippedPeriods(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 4, 15)) // May 15 → current period May 1
    );

    expect(result).toEqual({ confirmationsCreated: 0 });
    expect(txInsertImpl).not.toHaveBeenCalled();
    expect(createConfirmationSnapshotMock).not.toHaveBeenCalled();
  });

  it("auto-confirms a skipped closed period with source 'auto' + per-debt rows", async () => {
    const plan = buildPlan({ confirmationDayOfMonth: 1 });

    // Latest confirmation is April; May was skipped; today is in June.
    selectImpl
      .mockReturnValueOnce(makeSelectChain([{ month: "2026-04-01" }])) // existing months
      .mockReturnValueOnce(
        makeSelectChain([buildConfirmation({ confirmationMonth: "2026-04-01" })])
      ) // latest
      .mockReturnValueOnce(makeSelectChain([])); // latest's debt rows

    // Projected opening of the skipped May period.
    getProjectedStateForMonthMock.mockResolvedValueOnce({
      ...buildProjectionMonth(),
      savings: 4321,
      investments: 1000,
      debts: [
        {
          debtId: "d1",
          name: "Card",
          balance: 600,
          scheduledPayment: 0,
          extraPayment: 0,
          interestAccrued: 0,
          payments: [],
        },
      ],
    });

    const autoRow = buildConfirmation({
      id: "auto-conf",
      confirmationMonth: "2026-05-01",
    });
    const insertAuto = mockTxInsertAuto(autoRow);
    const insertDebts = mockTxInsertDebts();
    txInsertImpl
      .mockReturnValueOnce(insertAuto)
      .mockReturnValueOnce(insertDebts);
    createConfirmationSnapshotMock.mockResolvedValue(undefined);

    const result = await autoConfirmSkippedPeriods(
      plan,
      USER_ID,
      new Date(Date.UTC(2026, 5, 15)) // June 15 → current period June 1
    );

    expect(result).toEqual({ confirmationsCreated: 1 });

    // Confirmation row written for May with source 'auto'.
    const confPayload = insertAuto.values.mock.calls[0][0];
    expect(confPayload).toMatchObject({
      planId: PLAN_ID,
      confirmationMonth: "2026-05-01",
      confirmedSavings: "4321.00",
      confirmedInvestments: "1000.00",
      source: "auto",
    });
    expect(insertAuto.onConflictDoNothing).toHaveBeenCalledOnce();

    // Per-debt breakdown written.
    const debtPayload = insertDebts.values.mock.calls[0][0];
    expect(debtPayload).toEqual([
      { confirmationId: "auto-conf", debtId: "d1", debtKey: "d1", confirmedBalance: "600.00" },
    ]);

    // Audit snapshot dated at the skipped period's anchor.
    expect(createConfirmationSnapshotMock).toHaveBeenCalledWith(
      PLAN_ID,
      USER_ID,
      new Date(Date.UTC(2026, 4, 1))
    );
  });
});

describe("autoConfirmSkippedPeriods — anchor changes (F26)", () => {
  it("doesn't write an auto row into a period that already holds a confirmation", async () => {
    // Anchor now 15. Rows: a user confirmation on Apr 20 (latest by date is
    // the old-anchor auto row "2026-06-01", in the May 15 – Jun 14 period).
    // Today Jul 20 → current period Jul 15; closed after the baseline: Jun 15.
    const plan = buildPlan({ confirmationDayOfMonth: 15 });
    selectImpl
      .mockReturnValueOnce(makeSelectChain([{ month: "2026-04-20" }, { month: "2026-06-01" }]))
      .mockReturnValueOnce(
        makeSelectChain([buildConfirmation({ confirmationMonth: "2026-06-01", source: "auto" } as never)])
      )
      .mockReturnValueOnce(makeSelectChain([]));
    getProjectedStateForMonthMock.mockResolvedValue({ ...buildProjectionMonth(), debts: [] });
    const insertAuto: Record<string, ReturnType<typeof vi.fn>> = {};
    insertAuto.values = vi.fn().mockReturnValue(insertAuto);
    insertAuto.onConflictDoNothing = vi.fn().mockReturnValue(insertAuto);
    insertAuto.returning = vi.fn().mockResolvedValue([buildConfirmation({ id: "a" })]);
    txInsertImpl.mockReturnValue(insertAuto);
    createConfirmationSnapshotMock.mockResolvedValue(undefined);

    const result = await autoConfirmSkippedPeriods(plan, USER_ID, new Date(Date.UTC(2026, 6, 20)));

    // Only Jun 15 is written — May 15 – Jun 14 already has the Jun 1 row.
    expect(result).toEqual({ confirmationsCreated: 1 });
    expect(insertAuto.values.mock.calls.map((c) => c[0].confirmationMonth)).toEqual(["2026-06-15"]);
  });
});

describe("autoConfirmSkippedPeriods — never before the plan's balances (balances_as_of)", () => {
  // Every period ending on/before the day the balances are stated on is
  // already IN them. The calibrated plan starts from that statement, so the
  // "projected opening" of an earlier period is just today's balances — and
  // the cron used to write it, with a `confirmation` snapshot, for every
  // period since the plan's start, which the chart then drew as real past.
  function stageInserts(): Record<string, ReturnType<typeof vi.fn>> {
    const insert: Record<string, ReturnType<typeof vi.fn>> = {};
    insert.values = vi.fn().mockReturnValue(insert);
    insert.onConflictDoNothing = vi.fn().mockReturnValue(insert);
    insert.returning = vi.fn().mockResolvedValue([buildConfirmation({ id: "a" })]);
    txInsertImpl.mockReturnValue(insert);
    getProjectedStateForMonthMock.mockResolvedValue({ ...buildProjectionMonth(), debts: [] });
    createConfirmationSnapshotMock.mockResolvedValue(undefined);
    return insert;
  }

  it("a plan created after its start month writes nothing for the periods before it", async () => {
    // Starts Jan 2026, created (balances stated) Oct 16; the cron runs Oct 17.
    const plan = buildPlan({ balancesAsOf: "2026-10-16" } as never);
    selectImpl
      .mockReturnValueOnce(makeSelectChain([])) // no confirmations at all
      .mockReturnValueOnce(makeSelectChain([])); // latest: none
    const insert = stageInserts();

    const result = await autoConfirmSkippedPeriods(plan, USER_ID, new Date(Date.UTC(2026, 9, 17)));

    expect(result).toEqual({ confirmationsCreated: 0 });
    expect(insert.values).not.toHaveBeenCalled();
    expect(createConfirmationSnapshotMock).not.toHaveBeenCalled();
  });

  it("a restatement newer than the latest confirmation: only periods after it", async () => {
    // Confirmed Jun 1, restated Sep 20, cron Nov 5: Jul–Sep are inside the
    // restated balances; only October (closed, after Sep 20) is skipped.
    const plan = buildPlan({ balancesAsOf: "2026-09-20" } as never);
    selectImpl
      .mockReturnValueOnce(makeSelectChain([{ month: "2026-06-01" }]))
      .mockReturnValueOnce(
        makeSelectChain([buildConfirmation({ confirmationMonth: "2026-06-01" })])
      )
      .mockReturnValueOnce(makeSelectChain([]));
    const insert = stageInserts();

    const result = await autoConfirmSkippedPeriods(plan, USER_ID, new Date(Date.UTC(2026, 10, 5)));

    expect(insert.values.mock.calls.map((c) => c[0].confirmationMonth)).toEqual(["2026-10-01"]);
    expect(result).toEqual({ confirmationsCreated: 1 });
  });

  it("a confirmation newer than the statement still sets the start, as before", async () => {
    const plan = buildPlan({ balancesAsOf: "2026-03-10" } as never);
    selectImpl
      .mockReturnValueOnce(makeSelectChain([{ month: "2026-04-01" }]))
      .mockReturnValueOnce(
        makeSelectChain([buildConfirmation({ confirmationMonth: "2026-04-01" })])
      )
      .mockReturnValueOnce(makeSelectChain([]));
    const insert = stageInserts();

    await autoConfirmSkippedPeriods(plan, USER_ID, new Date(Date.UTC(2026, 6, 15)));

    expect(insert.values.mock.calls.map((c) => c[0].confirmationMonth)).toEqual([
      "2026-05-01",
      "2026-06-01",
    ]);
  });
});

// ---------- getPlanForConfirmation ----------

