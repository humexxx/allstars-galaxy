import "server-only";

import { cache } from "react";

import { db, type DbTx } from "@/db";
import {
  financePlans,
  financePlanConfirmations,
  financePlanDebtConfirmations,
  financePlanIncomes,
  financePlanExpenses,
  financePlanDebts,
  financePlanLineOverrides,
} from "@/db/schema";
import { and, asc, eq, sql, type AnyColumn, type SQL } from "drizzle-orm";

import type {
  FinancePlan,
  FinancePlanWithLines,
} from "@/types/finance";
import { createFinancePlanSchema } from "@/schemas/finance";
import type {
  CreateFinancePlanData,
  UpdateFinancePlanData,
} from "@/schemas/finance";

import type { OpeningRestatement } from "@/lib/finance/opening-balances";
import { nextPlanColor } from "@/lib/finance/plan-colors";
import { isoDay } from "@/lib/finance/schedule";

import { noteConfirmationWrite } from "./finance-history";
import { ensureOwnedRow } from "./ownership";

// ---------- helpers ----------

export async function ensureOwnership(planId: string, userId: string): Promise<void> {
  await ensureOwnedRow({
    table: financePlans,
    idColumn: financePlans.id,
    id: planId,
    userId,
    entity: "Plan",
  });
}

// ---------- plan CRUD ----------

/**
 * Request-cached: the dashboard's finance card and the plans layout both list
 * the user's plans during one render, so the second call is free.
 */
export const listUserPlans = cache(async function listUserPlans(
  userId: string
): Promise<FinancePlan[]> {
  return db
    .select()
    .from(financePlans)
    .where(eq(financePlans.userId, userId))
    .orderBy(asc(financePlans.createdAt));
});

/**
 * Wrapped in React's `cache()` so calls from `generateMetadata` and the page
 * body within the same request hit the DB once. Args are part of the cache
 * key, so the per-user filter remains safe.
 */
export const getPlanWithLines = cache(async function getPlanWithLines(
  planId: string,
  userId: string
): Promise<FinancePlanWithLines | null> {
  // The lines leave with the plan instead of after it. They are only handed
  // back once the plan row proves the plan is this user's.
  const [[plan], incomes, expenses, debts, overrides] = await Promise.all([
    db
      .select()
      .from(financePlans)
      .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId))),
    db
      .select()
      .from(financePlanIncomes)
      .where(eq(financePlanIncomes.planId, planId))
      .orderBy(asc(financePlanIncomes.sortOrder), asc(financePlanIncomes.createdAt)),
    db
      .select()
      .from(financePlanExpenses)
      .where(eq(financePlanExpenses.planId, planId))
      .orderBy(asc(financePlanExpenses.sortOrder), asc(financePlanExpenses.createdAt)),
    db
      .select()
      .from(financePlanDebts)
      .where(eq(financePlanDebts.planId, planId))
      .orderBy(asc(financePlanDebts.sortOrder), asc(financePlanDebts.createdAt)),
    db
      .select()
      .from(financePlanLineOverrides)
      .where(eq(financePlanLineOverrides.planId, planId)),
  ]);
  if (!plan) return null;

  return { ...plan, incomes, expenses, debts, overrides };
});

/** A line table's rows for every plan of one user, named in the statement. */
function ofUsersPlans(planId: AnyColumn, userId: string): SQL {
  return sql`${planId} in (select ${financePlans.id} from ${financePlans} where ${financePlans.userId} = ${userId})`;
}

/**
 * Every plan the user owns with its lines, in five queries that leave
 * together however many plans there are. The list and compare pages project
 * every plan; loading each one through `getPlanWithLines` was one round-trip
 * per plan, and reading the lines by the plans' ids was a second one.
 */
export const listUserPlansWithLines = cache(async function listUserPlansWithLines(
  userId: string
): Promise<FinancePlanWithLines[]> {
  const [plans, incomes, expenses, debts, overrides] = await Promise.all([
    listUserPlans(userId),
    db
      .select()
      .from(financePlanIncomes)
      .where(ofUsersPlans(financePlanIncomes.planId, userId))
      .orderBy(asc(financePlanIncomes.sortOrder), asc(financePlanIncomes.createdAt)),
    db
      .select()
      .from(financePlanExpenses)
      .where(ofUsersPlans(financePlanExpenses.planId, userId))
      .orderBy(asc(financePlanExpenses.sortOrder), asc(financePlanExpenses.createdAt)),
    db
      .select()
      .from(financePlanDebts)
      .where(ofUsersPlans(financePlanDebts.planId, userId))
      .orderBy(asc(financePlanDebts.sortOrder), asc(financePlanDebts.createdAt)),
    db
      .select()
      .from(financePlanLineOverrides)
      .where(ofUsersPlans(financePlanLineOverrides.planId, userId)),
  ]);

  const byPlan = <T extends { planId: string }>(rows: T[], planId: string): T[] =>
    rows.filter((r) => r.planId === planId);
  return plans.map((plan) => ({
    ...plan,
    incomes: byPlan(incomes, plan.id),
    expenses: byPlan(expenses, plan.id),
    debts: byPlan(debts, plan.id),
    overrides: byPlan(overrides, plan.id),
  }));
});

/**
 * One plan out of the user's whole set. The set is request-cached, so a page
 * that also needs a scenario's base plan reads it once: asking for this plan
 * and its base by id was the same five queries twice over.
 */
export async function findUserPlanWithLines(
  planId: string,
  userId: string
): Promise<FinancePlanWithLines | null> {
  const plans = await listUserPlansWithLines(userId);
  return plans.find((plan) => plan.id === planId) ?? null;
}

/**
 * `today` is the reader's calendar day: the opening balances typed into the
 * form are as of it (`balances_as_of`).
 */
export async function createPlan(
  userId: string,
  data: CreateFinancePlanData,
  today?: Date
): Promise<FinancePlan> {
  return db.transaction(async (tx) => {
    // Auto-set as main when the user has no plans yet. Keeps the
    // confirmation host / dashboard finance card pointed at something
    // useful from the very first plan onwards.
    const existing = await tx
      .select({ color: financePlans.color })
      .from(financePlans)
      .where(eq(financePlans.userId, userId));
    const shouldBeMain = existing.length === 0;

    const [plan] = await tx
      .insert(financePlans)
      .values({
        userId,
        name: data.name,
        description: data.description ?? null,
        startMonth: data.startMonth,
        monthsAhead: data.monthsAhead,
        initialSavings: data.initialSavings,
        monthlySavingsRate: data.monthlySavingsRate,
        includePortfolio: data.includePortfolio,
        surplusToDebtsPercent: data.surplusToDebtsPercent,
        debtStrategy: data.debtStrategy,
        autoInvestPercent: data.autoInvestPercent,
        autoInvestMethodId: data.autoInvestMethodId ?? null,
        autoInvestCustomRate: data.autoInvestCustomRate ?? null,
        initialInvestments: data.initialInvestments,
        confirmationDayOfMonth: data.confirmationDayOfMonth,
        color: data.color ?? nextPlanColor(existing.map((p) => p.color)),
        balancesAsOf: today ? isoDay(today) : null,
        isMain: shouldBeMain,
      })
      .returning();
    return plan;
  });
}

/**
 * A plan's opening balances restated as of one day — see
 * `lib/finance/opening-balances.ts`. `syncConfirmationId` names a
 * confirmation made on that same day, which is updated to match so the two
 * statements of that day agree.
 */
export type PlanRestatement = OpeningRestatement & { syncConfirmationId: string | null };

/**
 * Writes a restatement's debt balances, re-dates the plan and syncs a
 * same-day confirmation. `extraDebts` are debts created in the same
 * transaction (not yet in `debtBalances`).
 */
export async function writeRestatement(
  tx: DbTx,
  planId: string,
  r: PlanRestatement,
  extraDebts: { id: string; balance: string }[] = []
): Promise<void> {
  await tx
    .update(financePlans)
    .set({
      initialSavings: r.initialSavings,
      initialInvestments: r.initialInvestments,
      balancesAsOf: r.balancesAsOf,
      updatedAt: new Date(),
    })
    .where(eq(financePlans.id, planId));
  for (const [debtId, balance] of Object.entries(r.debtBalances)) {
    await tx
      .update(financePlanDebts)
      .set({ initialBalance: balance })
      .where(and(eq(financePlanDebts.id, debtId), eq(financePlanDebts.planId, planId)));
  }
  if (r.syncConfirmationId) {
    await tx
      .update(financePlanConfirmations)
      .set({
        confirmedSavings: r.initialSavings,
        confirmedInvestments: r.initialInvestments,
        confirmedAt: new Date(),
      })
      .where(
        and(
          eq(financePlanConfirmations.id, r.syncConfirmationId),
          eq(financePlanConfirmations.planId, planId)
        )
      );
    await tx
      .delete(financePlanDebtConfirmations)
      .where(eq(financePlanDebtConfirmations.confirmationId, r.syncConfirmationId));
    const rows = [
      ...Object.entries(r.debtBalances).map(([debtId, balance]) => ({ debtId, balance })),
      ...extraDebts.map((d) => ({ debtId: d.id, balance: d.balance })),
    ];
    if (rows.length > 0) {
      const keys = await tx
        .select({ id: financePlanDebts.id, debtKey: financePlanDebts.debtKey })
        .from(financePlanDebts)
        .where(eq(financePlanDebts.planId, planId));
      const keyById = new Map(keys.map((d) => [d.id, d.debtKey ?? d.id]));
      await tx.insert(financePlanDebtConfirmations).values(
        rows.map((row) => ({
          confirmationId: r.syncConfirmationId!,
          debtId: row.debtId,
          debtKey: keyById.get(row.debtId) ?? row.debtId,
          confirmedBalance: row.balance,
        }))
      );
    }
  }
}

/**
 * `restatement` (from `restateOpeningBalances`) is passed when the edit
 * changes an opening balance: the whole set is then restated as of that day.
 * Opening balances change ONLY that way — without one they are left alone,
 * since a figure written without re-dating `balances_as_of` would be claimed
 * as of a day it was never true on.
 */
export async function updatePlan(
  userId: string,
  data: UpdateFinancePlanData,
  restatement?: PlanRestatement | null
): Promise<FinancePlan> {
  await ensureOwnership(data.id, userId);
  if (data.basedOnPlanId != null) {
    if (data.basedOnPlanId === data.id) {
      throw new Error("A plan cannot be based on itself");
    }
    // The base plan must exist and belong to the same user.
    await ensureOwnership(data.basedOnPlanId, userId);
  }
  const run = async (exec: typeof db | DbTx): Promise<FinancePlan | undefined> => {
    const [plan] = await exec
      .update(financePlans)
      .set({
        name: data.name,
        description: data.description ?? null,
        startMonth: data.startMonth,
        monthsAhead: data.monthsAhead,
        monthlySavingsRate: data.monthlySavingsRate,
        includePortfolio: data.includePortfolio,
        surplusToDebtsPercent: data.surplusToDebtsPercent,
        debtStrategy: data.debtStrategy,
        autoInvestPercent: data.autoInvestPercent,
        autoInvestMethodId: data.autoInvestMethodId ?? null,
        autoInvestCustomRate: data.autoInvestCustomRate ?? null,
        confirmationDayOfMonth: data.confirmationDayOfMonth,
        color: data.color,
        // undefined leaves the link untouched; null explicitly detaches.
        basedOnPlanId: data.basedOnPlanId,
        ...(restatement
          ? {
              initialSavings: restatement.initialSavings,
              initialInvestments: restatement.initialInvestments,
              balancesAsOf: restatement.balancesAsOf,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(financePlans.id, data.id), eq(financePlans.userId, userId)))
      .returning();
    return plan;
  };
  const plan = restatement
    ? await db.transaction(async (tx) => {
        const updated = await run(tx);
        if (updated) await writeRestatement(tx, data.id, restatement);
        return updated;
      })
    : await run(db);
  if (restatement) noteConfirmationWrite();
  // Ownership was checked above, so a miss means the plan was deleted since.
  if (!plan) throw new Error("Plan not found");
  return plan;
}

/** The name of the plan every account starts with. */
export const DEFAULT_PLAN_NAME = "My plan";

/** Thrown when a delete would leave the account with no plan. */
export class LastPlanError extends Error {
  constructor() {
    super("An account always keeps one plan. Create another before deleting this one.");
  }
}

/**
 * Every account has a plan: the dashboard, the confirmation host and the
 * portfolio's projections all read one. An account with none gets an empty
 * one, marked main — nothing in it, the monthly confirmation off until there
 * is something to confirm. `today` is the reader's calendar day (it dates the
 * plan's start month), so a caller only asks once it knows the reader's zone.
 * Returns the plan it made, or null when the account already had one.
 */
export async function ensureDefaultPlan(userId: string, today: Date): Promise<FinancePlan | null> {
  const [existing] = await db
    .select({ id: financePlans.id })
    .from(financePlans)
    .where(eq(financePlans.userId, userId))
    .limit(1);
  if (existing) return null;
  const data = createFinancePlanSchema.parse({
    name: DEFAULT_PLAN_NAME,
    startMonth: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)),
    monthsAhead: 120,
    confirmationDayOfMonth: 0,
  });
  try {
    return await createPlan(userId, data, today);
  } catch (error) {
    // Two renders of a first visit can both get here; the one-main-plan index
    // lets a single insert through, and the other has nothing left to do.
    console.warn("default plan not created (already there?):", error);
    return null;
  }
}

export async function deletePlan(userId: string, planId: string): Promise<void> {
  await ensureOwnership(planId, userId);
  await db.transaction(async (tx) => {
    const owned = await tx
      .select({ id: financePlans.id })
      .from(financePlans)
      .where(eq(financePlans.userId, userId))
      .limit(2);
    if (owned.length <= 1) throw new LastPlanError();

    // Was this the main plan? If so, after deletion we need to promote
    // another plan to keep the user with a main (so the confirmation host
    // and dashboard finance card still have a target).
    const [target] = await tx
      .select({ isMain: financePlans.isMain })
      .from(financePlans)
      .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId)));

    await tx
      .delete(financePlans)
      .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId)));

    if (target?.isMain) {
      const [nextOldest] = await tx
        .select({ id: financePlans.id })
        .from(financePlans)
        .where(eq(financePlans.userId, userId))
        .orderBy(asc(financePlans.createdAt))
        .limit(1);
      if (nextOldest) {
        await tx
          .update(financePlans)
          .set({ isMain: true })
          .where(eq(financePlans.id, nextOldest.id));
      }
    }
  });
  // Its confirmations stay (the plan id is set null), but which plan is main
  // may have changed, and with it which legacy rows count.
  noteConfirmationWrite();
}

/**
 * Atomically marks `planId` as the user's main plan and clears the flag on
 * every other plan they own. Enforced at the DB level by the partial unique
 * index, but the transaction makes the swap race-free.
 */
export async function setMainPlan(
  userId: string,
  planId: string
): Promise<void> {
  await ensureOwnership(planId, userId);
  await db.transaction(async (tx) => {
    // Clear the flag on every other plan first so the partial unique index
    // doesn't fire when we try to set the new one.
    await tx
      .update(financePlans)
      .set({ isMain: false })
      .where(
        and(eq(financePlans.userId, userId), eq(financePlans.isMain, true))
      );
    await tx
      .update(financePlans)
      .set({ isMain: true })
      .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId)));
  });
}

/** Repaints a single plan without touching any other field. */
export async function setPlanColor(
  userId: string,
  planId: string,
  color: string
): Promise<void> {
  await ensureOwnership(planId, userId);
  await db
    .update(financePlans)
    .set({ color, updatedAt: new Date() })
    .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId)));
}

/**
 * Returns the user's main plan, or null if none has been marked.
 *
 * Request-cached: the dashboard's finance card and its confirmation host both
 * resolve the main plan in the same render.
 */
export const getMainPlan = cache(async function getMainPlan(
  userId: string
): Promise<FinancePlan | null> {
  const [plan] = await db
    .select()
    .from(financePlans)
    .where(and(eq(financePlans.userId, userId), eq(financePlans.isMain, true)))
    .limit(1);
  return plan ?? null;
});

type CloneOptions = { asScenario?: boolean };

/**
 * `clonePlan`, also returning where each line went: `"income:<old id>"` →
 * the copy's line id (likewise `expense:` and `debt:`), so a caller can change
 * the copy's lines by the source's ids.
 */
export async function clonePlanWithLineIds(
  userId: string,
  sourcePlanId: string,
  newName: string,
  options: CloneOptions = {}
): Promise<{ plan: FinancePlan; lineIds: ReadonlyMap<string, string> }> {
  const source = await getPlanWithLines(sourcePlanId, userId);
  if (!source) throw new Error("Plan not found");
  // Its own line colour: a copy wearing its source's drew the two plans as one.
  // Read fresh, not through the request cache: a plan created moments ago in
  // the same request (the assistant's create then copy) must count.
  const worn = await db
    .select({ color: financePlans.color })
    .from(financePlans)
    .where(eq(financePlans.userId, userId));
  const color = nextPlanColor(worn.map((p) => p.color));

  // One transaction: a clone either arrives whole (plan, lines AND the
  // per-month overrides pointing at them) or not at all.
  return db.transaction(async (tx) => {
    const [plan] = await tx
      .insert(financePlans)
      .values({
        userId,
        name: newName,
        description: source.description,
        startMonth: source.startMonth,
        monthsAhead: source.monthsAhead,
        initialSavings: source.initialSavings,
        monthlySavingsRate: source.monthlySavingsRate,
        includePortfolio: source.includePortfolio,
        surplusToDebtsPercent: source.surplusToDebtsPercent,
        debtStrategy: source.debtStrategy,
        autoInvestPercent: source.autoInvestPercent,
        autoInvestMethodId: source.autoInvestMethodId,
        autoInvestCustomRate: source.autoInvestCustomRate,
        initialInvestments: source.initialInvestments,
        // Keep the accounting-period anchor: without it the clone falls back to
        // day 1 and its periods drift out of alignment with the source plan.
        confirmationDayOfMonth: source.confirmationDayOfMonth,
        color,
        // Same balances, stated on the same day — the clone opens exactly
        // where its source does.
        balancesAsOf: source.balancesAsOf,
        basedOnPlanId: options.asScenario ? source.id : null,
      })
      .returning();

    // Old line id → new line id, per side. Overrides reference their line
    // polymorphically (no FK), so they have to be re-pointed by hand — a clone
    // that dropped them projected a skipped rent as paid and diverged from an
    // unchanged base. Confirmations are deliberately NOT copied: a scenario is
    // a what-if, and the comparison runs both plans on the same basis.
    const idMap = new Map<string, string>();
    const remember = (side: string, from: { id: string }[], to: { id: string }[]): void => {
      from.forEach((row, i) => {
        if (to[i]) idMap.set(`${side}:${row.id}`, to[i].id);
      });
    };

    if (source.incomes.length > 0) {
      const rows = await tx
        .insert(financePlanIncomes)
        .values(
          source.incomes.map((i) => ({
            planId: plan.id,
            name: i.name,
            monthlyAmount: i.monthlyAmount,
            kind: i.kind,
            owedToMe: i.owedToMe,
            dayOfMonth: i.dayOfMonth,
            date: i.date,
            startDate: i.startDate,
            endDate: i.endDate,
            recurrenceType: i.recurrenceType,
            weekOfMonth: i.weekOfMonth,
            dayOfWeek: i.dayOfWeek,
            intervalMonths: i.intervalMonths,
            recurrenceStart: i.recurrenceStart,
            sortOrder: i.sortOrder,
          }))
        )
        .returning({ id: financePlanIncomes.id });
      remember("income", source.incomes, rows);
    }
    if (source.expenses.length > 0) {
      const rows = await tx
        .insert(financePlanExpenses)
        .values(
          source.expenses.map((e) => ({
            planId: plan.id,
            name: e.name,
            monthlyAmount: e.monthlyAmount,
            kind: e.kind,
            dayOfMonth: e.dayOfMonth,
            date: e.date,
            recurrenceType: e.recurrenceType,
            weekOfMonth: e.weekOfMonth,
            dayOfWeek: e.dayOfWeek,
            intervalMonths: e.intervalMonths,
            recurrenceStart: e.recurrenceStart,
            sortOrder: e.sortOrder,
          }))
        )
        .returning({ id: financePlanExpenses.id });
      remember("expense", source.expenses, rows);
    }
    if (source.debts.length > 0) {
      const rows = await tx
        .insert(financePlanDebts)
        .values(
          source.debts.map((d) => ({
            planId: plan.id,
            name: d.name,
            // The same debt in both plans: a confirmed balance reaches each.
            debtKey: d.debtKey ?? d.id,
            initialBalance: d.initialBalance,
            monthlyInterestRate: d.monthlyInterestRate,
            monthlyPayment: d.monthlyPayment,
            paymentType: d.paymentType,
            minPaymentPercent: d.minPaymentPercent,
            minPaymentFloor: d.minPaymentFloor,
            dayOfMonth: d.dayOfMonth,
            recurrenceType: d.recurrenceType,
            weekOfMonth: d.weekOfMonth,
            dayOfWeek: d.dayOfWeek,
            intervalMonths: d.intervalMonths,
            recurrenceStart: d.recurrenceStart,
            sortOrder: d.sortOrder,
          }))
        )
        .returning({ id: financePlanDebts.id });
      remember("debt", source.debts, rows);
    }

    const overrides = cloneOverrides(source.overrides, plan.id, idMap);
    if (overrides.length > 0) {
      await tx.insert(financePlanLineOverrides).values(overrides);
    }

    return { plan, lineIds: idMap };
  });
}

/**
 * The source plan's overrides re-pointed at the clone's lines. Overrides whose
 * line didn't come across (a dangling id) are dropped. Exported for tests.
 */
export function cloneOverrides(
  overrides: FinancePlanWithLines["overrides"],
  newPlanId: string,
  idMap: ReadonlyMap<string, string>
): Array<{
  planId: string;
  parentSide: FinancePlanWithLines["overrides"][number]["parentSide"];
  parentId: string;
  monthYear: string;
  action: FinancePlanWithLines["overrides"][number]["action"];
  date: string | null;
  monthlyAmount: string | null;
}> {
  return overrides.flatMap((o) => {
    const parentId = idMap.get(`${o.parentSide}:${o.parentId}`);
    if (!parentId) return [];
    return [
      {
        planId: newPlanId,
        parentSide: o.parentSide,
        parentId,
        monthYear: o.monthYear,
        action: o.action,
        date: o.date,
        monthlyAmount: o.monthlyAmount,
      },
    ];
  });
}
