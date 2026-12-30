import "server-only";

import { and, eq } from "drizzle-orm";

import { db, type DbTx } from "@/db";
import {
  financePlanDebts,
  financePlanExpenses,
  financePlanIncomes,
  financePlanLineOverrides,
} from "@/db/schema";
import type {
  DeleteLineOverrideData,
  LineOverrideData,
  PlanDebtData,
  PlanExpenseData,
  PlanIncomeData,
  UpdatePlanDebtData,
  UpdatePlanExpenseData,
  UpdatePlanIncomeData,
} from "@/schemas/finance";
import type { FinancePlanDebt, FinancePlanExpense, FinancePlanIncome } from "@/types/finance";

import { noteConfirmationWrite } from "./finance-history";
import { ensureOwnership, writeRestatement, type PlanRestatement } from "./finance-plan-service";

type LineSide = LineOverrideData["parentSide"];

function lineTable(
  side: LineSide
): typeof financePlanIncomes | typeof financePlanExpenses | typeof financePlanDebts {
  return side === "income"
    ? financePlanIncomes
    : side === "expense"
      ? financePlanExpenses
      : financePlanDebts;
}

// ---------- columns ----------
//
// What a line's insert and update both write. `sortOrder` stays with the
// caller: an insert defaults it to 0, an update leaves it alone when unset.

type LineColumns<Row> = Omit<Row, "id" | "planId" | "sortOrder" | "createdAt">;

function recurrenceColumns(
  data: PlanIncomeData | PlanExpenseData | PlanDebtData
): Pick<
  typeof financePlanDebts.$inferInsert,
  "dayOfMonth" | "recurrenceType" | "weekOfMonth" | "dayOfWeek" | "intervalMonths" | "recurrenceStart"
> {
  return {
    dayOfMonth: data.dayOfMonth ?? null,
    recurrenceType: data.recurrenceType,
    weekOfMonth: data.weekOfMonth ?? null,
    dayOfWeek: data.dayOfWeek ?? null,
    intervalMonths: data.intervalMonths ?? null,
    recurrenceStart: data.recurrenceStart ?? null,
  };
}

function incomeColumns(data: PlanIncomeData): LineColumns<typeof financePlanIncomes.$inferInsert> {
  return {
    name: data.name,
    monthlyAmount: data.monthlyAmount,
    kind: data.kind,
    owedToMe: data.owedToMe,
    date: data.kind === "one_time" ? data.date ?? null : null,
    startDate: data.kind === "recurring" ? data.startDate ?? null : null,
    endDate: data.kind === "recurring" ? data.endDate ?? null : null,
    ...recurrenceColumns(data),
  };
}

function expenseColumns(data: PlanExpenseData): LineColumns<typeof financePlanExpenses.$inferInsert> {
  return {
    name: data.name,
    monthlyAmount: data.monthlyAmount,
    kind: data.kind,
    date: data.kind === "one_time" ? data.date ?? null : null,
    ...recurrenceColumns(data),
  };
}

function debtColumns(data: PlanDebtData): LineColumns<typeof financePlanDebts.$inferInsert> {
  return {
    name: data.name,
    initialBalance: data.initialBalance,
    monthlyInterestRate: data.monthlyInterestRate,
    monthlyPayment: data.monthlyPayment,
    paymentType: data.paymentType,
    minPaymentPercent: data.minPaymentPercent,
    minPaymentFloor: data.minPaymentFloor,
    ...recurrenceColumns(data),
  };
}

// ---------- income / expense / debt CRUD ----------

async function deleteLine(
  userId: string,
  planId: string,
  side: LineSide,
  lineId: string
): Promise<void> {
  await ensureOwnership(planId, userId);
  const table = lineTable(side);
  // Cascade: kill any per-month overrides pointing at this line. The DB
  // can't enforce it because parentId is a polymorphic FK.
  await db.transaction(async (tx) => {
    await tx
      .delete(financePlanLineOverrides)
      .where(
        and(
          eq(financePlanLineOverrides.planId, planId),
          eq(financePlanLineOverrides.parentSide, side),
          eq(financePlanLineOverrides.parentId, lineId)
        )
      );
    await tx.delete(table).where(and(eq(table.id, lineId), eq(table.planId, planId)));
  });
}

export async function addIncome(
  userId: string,
  planId: string,
  data: PlanIncomeData
): Promise<FinancePlanIncome> {
  await ensureOwnership(planId, userId);
  const [row] = await db
    .insert(financePlanIncomes)
    .values({
      planId,
      ...incomeColumns(data),
      sortOrder: data.sortOrder ?? 0,
    })
    .returning();
  return row;
}

export async function updateIncome(
  userId: string,
  planId: string,
  data: UpdatePlanIncomeData
): Promise<FinancePlanIncome> {
  await ensureOwnership(planId, userId);
  const [row] = await db
    .update(financePlanIncomes)
    .set({
      ...incomeColumns(data),
      sortOrder: data.sortOrder,
    })
    .where(and(eq(financePlanIncomes.id, data.id), eq(financePlanIncomes.planId, planId)))
    .returning();
  // The plan is the user's, but the line id is the caller's: one from another
  // plan matches nothing.
  if (!row) throw new Error("Income not found on this plan");
  return row;
}

export async function deleteIncome(
  userId: string,
  planId: string,
  incomeId: string
): Promise<void> {
  await deleteLine(userId, planId, "income", incomeId);
}

export async function addExpense(
  userId: string,
  planId: string,
  data: PlanExpenseData
): Promise<FinancePlanExpense> {
  await ensureOwnership(planId, userId);
  const [row] = await db
    .insert(financePlanExpenses)
    .values({
      planId,
      ...expenseColumns(data),
      sortOrder: data.sortOrder ?? 0,
    })
    .returning();
  return row;
}

export async function updateExpense(
  userId: string,
  planId: string,
  data: UpdatePlanExpenseData
): Promise<FinancePlanExpense> {
  await ensureOwnership(planId, userId);
  const [row] = await db
    .update(financePlanExpenses)
    .set({
      ...expenseColumns(data),
      sortOrder: data.sortOrder,
    })
    .where(and(eq(financePlanExpenses.id, data.id), eq(financePlanExpenses.planId, planId)))
    .returning();
  // The plan is the user's, but the line id is the caller's: one from another
  // plan matches nothing.
  if (!row) throw new Error("Expense not found on this plan");
  return row;
}

export async function deleteExpense(
  userId: string,
  planId: string,
  expenseId: string
): Promise<void> {
  await deleteLine(userId, planId, "expense", expenseId);
}

export async function addDebt(
  userId: string,
  planId: string,
  data: PlanDebtData,
  restatement?: PlanRestatement | null
): Promise<FinancePlanDebt> {
  await ensureOwnership(planId, userId);
  if (restatement) {
    // The new debt's balance is as of today like the rest of the set.
    const added = await db.transaction(async (tx) => {
      const [row] = await insertDebt(tx, planId, data);
      await writeRestatement(tx, planId, restatement, [
        { id: row.id, balance: data.initialBalance },
      ]);
      return row;
    });
    noteConfirmationWrite();
    return added;
  }
  const [row] = await insertDebt(db, planId, data);
  return row;
}

function insertDebt(
  exec: typeof db | DbTx,
  planId: string,
  data: PlanDebtData
): Promise<FinancePlanDebt[]> {
  return exec
    .insert(financePlanDebts)
    .values({
      planId,
      ...debtColumns(data),
      sortOrder: data.sortOrder ?? 0,
    })
    .returning();
}

export async function updateDebt(
  userId: string,
  planId: string,
  data: UpdatePlanDebtData,
  restatement?: PlanRestatement | null
): Promise<FinancePlanDebt> {
  await ensureOwnership(planId, userId);
  const run = async (exec: typeof db | DbTx): Promise<FinancePlanDebt | undefined> => {
    const [row] = await exec
      .update(financePlanDebts)
      .set({
        ...debtColumns(data),
        sortOrder: data.sortOrder,
      })
      .where(and(eq(financePlanDebts.id, data.id), eq(financePlanDebts.planId, planId)))
      .returning();
    return row;
  };
  const row = restatement
    ? await db.transaction(async (tx) => {
        const updated = await run(tx);
        if (updated) await writeRestatement(tx, planId, restatement);
        return updated;
      })
    : await run(db);
  if (restatement) noteConfirmationWrite();
  // The plan is the user's, but the line id is the caller's: one from another
  // plan matches nothing.
  if (!row) throw new Error("Debt not found on this plan");
  return row;
}

export async function deleteDebt(
  userId: string,
  planId: string,
  debtId: string
): Promise<void> {
  await deleteLine(userId, planId, "debt", debtId);
}

// ---------- per-month line overrides ----------

/**
 * Whether `lineId` is a line of `planId` on `side`. Overrides point at their
 * line polymorphically (no FK), so nothing else stops a caller from aiming
 * one at another plan's line.
 */
async function isLineOfPlan(
  exec: typeof db | DbTx,
  side: LineSide,
  lineId: string,
  planId: string
): Promise<boolean> {
  const table = lineTable(side);
  const [row] = await exec
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, lineId), eq(table.planId, planId)))
    .limit(1);
  return row !== undefined;
}

/**
 * Upserts a single override for (parentSide, parentId, monthYear). The unique
 * index on those three columns makes this an idempotent replace: writing a
 * second override for the same recurring entry in the same month replaces
 * whatever was there before.
 *
 * That key has no plan in it, so owning `planId` proves nothing about the
 * row a conflict lands on: the line must be checked to be this plan's first
 * (in the same transaction), or a caller could pass their own plan with
 * another user's income id and overwrite that user's override. Once it is,
 * the key is effectively plan-scoped — a line belongs to exactly one plan.
 */
export async function upsertLineOverride(
  userId: string,
  planId: string,
  data: LineOverrideData
): Promise<void> {
  await ensureOwnership(planId, userId);
  const fields = {
    action: data.action,
    date: data.action === "reschedule" ? data.date ?? null : null,
    monthlyAmount: data.action === "amount" ? data.monthlyAmount ?? null : null,
  };
  await db.transaction(async (tx) => {
    if (!(await isLineOfPlan(tx, data.parentSide, data.parentId, planId))) {
      throw new Error("Line not found on this plan");
    }
    await tx
      .insert(financePlanLineOverrides)
      .values({
        planId,
        parentSide: data.parentSide,
        parentId: data.parentId,
        monthYear: data.monthYear,
        ...fields,
      })
      .onConflictDoUpdate({
        target: [
          financePlanLineOverrides.parentSide,
          financePlanLineOverrides.parentId,
          financePlanLineOverrides.monthYear,
        ],
        // `planId` too: the line is this plan's, so the row keyed by it is.
        // That reclaims a row aimed at this line from another plan before the
        // check above existed, which otherwise kept the slot and swallowed
        // every later write for the month.
        set: { planId, ...fields },
      });
  });
}

export async function deleteLineOverride(
  userId: string,
  planId: string,
  data: DeleteLineOverrideData
): Promise<void> {
  await ensureOwnership(planId, userId);
  // Scoped to the owned plan, so a foreign line id matches nothing here.
  await db
    .delete(financePlanLineOverrides)
    .where(
      and(
        eq(financePlanLineOverrides.planId, planId),
        eq(financePlanLineOverrides.parentSide, data.parentSide),
        eq(financePlanLineOverrides.parentId, data.parentId),
        eq(financePlanLineOverrides.monthYear, data.monthYear)
      )
    );
}
