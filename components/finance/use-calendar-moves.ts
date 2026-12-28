"use client";

import { useCallback, useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import {
  applyOptimistic,
  cadenceMonthOf,
  type DragPayload,
  type OptimisticUpdate,
} from "@/lib/finance/plan-calendar-model";
import { RESCHEDULE_MARGIN_MONTHS, rescheduleWithinReach } from "@/lib/finance/schedule";
import { dateFromDay, formatDay, formatMonthLong } from "@/lib/utils/date";
import type { DeleteLineOverrideData, LineOverrideData } from "@/schemas/finance";
import type { FinancePlanWithLines, OverrideSide } from "@/types/finance";

import type { DebtFormValues } from "./debt-form-dialog";
import type { LineFormValues } from "./line-form-dialog";

/** The mutation callbacks reject on failure, having already reported it. */
type CalendarMoveCallbacks = {
  onUpdateIncome: (id: string, input: LineFormValues) => Promise<void>;
  onUpdateExpense: (id: string, input: LineFormValues) => Promise<void>;
  onUpdateDebt: (id: string, input: DebtFormValues) => Promise<void>;
  onUpsertOverride: (input: LineOverrideData) => Promise<void>;
  onDeleteOverride: (input: DeleteLineOverrideData) => Promise<void>;
};

type CalendarMoves = {
  /** The plan with whatever move is still being saved already applied. */
  optimisticPlan: FinancePlanWithLines;
  applyMoveAll: (targetKey: string, payload: DragPayload) => void;
  applyJustThisMonth: (targetKey: string, payload: DragPayload) => void;
  handleSkipMonth: (side: OverrideSide, parentId: string, monthYear: string) => void;
  handleResetMonth: (side: OverrideSide, parentId: string, monthYear: string) => void;
};

/**
 * What a drag or a chip's menu does to the plan. Every handler is memoised:
 * the calendar's cells are, and an unstable one re-renders all of them.
 */
export function useCalendarMoves(
  plan: FinancePlanWithLines,
  {
    onUpdateIncome,
    onUpdateExpense,
    onUpdateDebt,
    onUpsertOverride,
    onDeleteOverride,
  }: CalendarMoveCallbacks
): CalendarMoves {
  // Optimistic snapshot — every operation that touches the plan applies its
  // change here first, so chips jump to the new position the moment the user
  // confirms. The wrapping startTransition keeps this state alive until the
  // server action resolves; on rejection it reverts automatically.
  const [optimisticPlan, addOptimistic] = useOptimistic<
    FinancePlanWithLines,
    OptimisticUpdate
  >(plan, applyOptimistic);
  const [, startOptimisticTransition] = useTransition();

  // "Move all" path — applies the existing global update to the parent record.
  // Income/expense one-time entries get their `date` rewritten; recurring
  // entries change `dayOfMonth` (or whatever else makes sense for the
  // recurrence type), which ripples to every month.
  const applyMoveAll = useCallback(
    (targetKey: string, payload: DragPayload) => {
      const target = dateFromDay(targetKey);
      if (!target) return;

      if (payload.side !== "debt") {
        const isIncome = payload.side === "income";
        const income = isIncome ? plan.incomes.find((i) => i.id === payload.id) : undefined;
        const line = isIncome ? income : plan.expenses.find((e) => e.id === payload.id);
        if (!line) return;
        const isOneTime = line.kind === "one_time";
        if (isOneTime && line.date === targetKey) return;
        if (
          !isOneTime &&
          line.recurrenceType === "monthly_day" &&
          (line.dayOfMonth ?? 1) === target.getDate()
        )
          return;
        const onUpdate = isIncome ? onUpdateIncome : onUpdateExpense;
        const noun = isIncome ? "Income" : "Expense";
        startOptimisticTransition(async () => {
          addOptimistic({
            kind: isIncome ? "income-move" : "expense-move",
            id: line.id,
            dayOfMonth: isOneTime ? null : target.getDate(),
            date: isOneTime ? targetKey : null,
          });
          try {
            await onUpdate(line.id, {
              name: line.name,
              monthlyAmount: line.monthlyAmount,
              kind: line.kind,
              ...(income && {
                owedToMe: income.owedToMe,
                startDate: income.startDate,
                endDate: income.endDate,
              }),
              dayOfMonth: isOneTime ? null : target.getDate(),
              date: isOneTime ? targetKey : null,
              // Dropping on a day means "this day every month". A weekday or
              // every-N rule would keep ignoring dayOfMonth and snap back.
              recurrenceType: isOneTime ? line.recurrenceType : "monthly_day",
              weekOfMonth: isOneTime ? line.weekOfMonth : null,
              dayOfWeek: isOneTime ? line.dayOfWeek : null,
              intervalMonths: line.intervalMonths,
              recurrenceStart: line.recurrenceStart,
            });
            toast.success(
              isOneTime
                ? `${noun} moved to ${formatDay(target)}`
                : `${noun} now hits day ${target.getDate()} of every month`
            );
          } catch {
            // Reported by the caller; the optimistic move reverts on its own.
          }
        });
        return;
      }

      // debt — always recurring
      const debt = plan.debts.find((d) => d.id === payload.id);
      if (!debt) return;
      if ((debt.dayOfMonth ?? 1) === target.getDate()) return;
      startOptimisticTransition(async () => {
        addOptimistic({
          kind: "debt-move",
          id: debt.id,
          dayOfMonth: target.getDate(),
        });
        try {
          await onUpdateDebt(debt.id, {
            name: debt.name,
            initialBalance: debt.initialBalance,
            monthlyInterestRate: debt.monthlyInterestRate,
            monthlyPayment: debt.monthlyPayment,
            paymentType: debt.paymentType,
            minPaymentPercent: debt.minPaymentPercent,
            minPaymentFloor: debt.minPaymentFloor,
            dayOfMonth: target.getDate(),
            // Same as incomes/expenses: the drop makes it a day-of-month rule.
            recurrenceType: "monthly_day",
            weekOfMonth: null,
            dayOfWeek: null,
            intervalMonths: debt.intervalMonths,
            recurrenceStart: debt.recurrenceStart,
          });
          toast.success(
            `Debt payment now scheduled for day ${target.getDate()} of every month`
          );
        } catch {
          // Reported by the caller; the optimistic move reverts on its own.
        }
      });
    },
    [
      plan.incomes,
      plan.expenses,
      plan.debts,
      addOptimistic,
      onUpdateIncome,
      onUpdateExpense,
      onUpdateDebt,
    ]
  );

  // Skip this month — writes a skip override for the chip's CADENCE month
  // (the one it belongs to, even when it was moved into another). Used by
  // the per-chip "⋯" menu so users can pause a recurring entry without
  // touching the schedule.
  const handleSkipMonth = useCallback(
    (
      side: OverrideSide,
      parentId: string,
      monthYear: string
    ) => {
      const d = dateFromDay(monthYear);
      if (!d) return;
      const key = { parentSide: side, parentId, monthYear };
      // A skip replaces whatever override the month already had; undoing it
      // puts that one back rather than clearing the month.
      const previous = plan.overrides.find(
        (o) => o.parentSide === side && o.parentId === parentId && o.monthYear === monthYear
      );
      const undo = (): void => {
        startOptimisticTransition(async () => {
          try {
            if (previous) {
              const restored = {
                ...key,
                action: previous.action,
                date: previous.date,
                monthlyAmount: previous.monthlyAmount,
              };
              addOptimistic({ kind: "upsert-override", ...restored });
              await onUpsertOverride(restored);
            } else {
              addOptimistic({ kind: "delete-override", ...key });
              await onDeleteOverride(key);
            }
          } catch {
            // Reported by the caller; the optimistic change reverts on its own.
          }
        });
      };
      // useOptimistic only persists the update while a transition is in
      // flight, so we wrap the server call here. If the server rejects, the
      // optimistic patch is dropped automatically and the toast surfaces.
      startOptimisticTransition(async () => {
        addOptimistic({
          kind: "upsert-override",
          parentSide: side,
          parentId,
          monthYear,
          action: "skip",
        });
        try {
          await onUpsertOverride({
            parentSide: side,
            parentId,
            monthYear,
            action: "skip",
          });
          toast.success(`Skipped for ${formatMonthLong(d)}`, {
            action: { label: "Undo", onClick: undo },
          });
        } catch {
          // Reported by the caller; the optimistic skip reverts on its own.
        }
      });
    },
    [plan.overrides, addOptimistic, onUpsertOverride, onDeleteOverride]
  );

  // Remove the override of the chip's cadence month — used to "undo" a
  // skip / amount / reschedule and restore the natural cadence (a chip moved
  // into another month goes back to its own).
  const handleResetMonth = useCallback(
    (
      side: OverrideSide,
      parentId: string,
      monthYear: string
    ) => {
      const d = dateFromDay(monthYear);
      if (!d) return;
      startOptimisticTransition(async () => {
        addOptimistic({
          kind: "delete-override",
          parentSide: side,
          parentId,
          monthYear,
        });
        try {
          await onDeleteOverride({ parentSide: side, parentId, monthYear });
          toast.success(`Override cleared for ${formatMonthLong(d)}`);
        } catch {
          // Reported by the caller; the optimistic change reverts on its own.
        }
      });
    },
    [addOptimistic, onDeleteOverride]
  );

  // "Just this month" path — writes a reschedule override keyed by the
  // occurrence's cadence month, so the parent's recurring cadence stays
  // untouched. The target may be any day, in another month too: overrides are
  // keyed by the month the cadence put the occurrence in, never by where it
  // lands, so moving March's payment to April 2 leaves April's own payment
  // (its own key) alone. Only a move beyond the resolver's reach is refused.
  const applyJustThisMonth = useCallback(
    (targetKey: string, payload: DragPayload) => {
      const monthYear = cadenceMonthOf(payload);
      const month = dateFromDay(monthYear);
      const target = dateFromDay(targetKey);
      if (!month || !target) return;
      if (!rescheduleWithinReach(monthYear, targetKey)) {
        toast.error(
          `A single occurrence can move at most ${RESCHEDULE_MARGIN_MONTHS} months from its own month`
        );
        return;
      }
      startOptimisticTransition(async () => {
        addOptimistic({
          kind: "upsert-override",
          parentSide: payload.side,
          parentId: payload.id,
          monthYear,
          action: "reschedule",
          date: targetKey,
        });
        try {
          await onUpsertOverride({
            parentSide: payload.side,
            parentId: payload.id,
            monthYear,
            action: "reschedule",
            date: targetKey,
          });
          toast.success(
            `${formatMonthLong(month)}'s occurrence moved to ${formatDay(target)}`
          );
        } catch {
          // Reported by the caller; the optimistic move reverts on its own.
        }
      });
    },
    [addOptimistic, onUpsertOverride]
  );

  return { optimisticPlan, applyMoveAll, applyJustThisMonth, handleSkipMonth, handleResetMonth };
}
