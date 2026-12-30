"use client";

import { useCallback, useMemo, useState } from "react";
import {
  eachDayOfInterval,
  endOfWeek,
  isSameDay,
  startOfWeek,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { deferred, useDeferredMount } from "@/components/ui/deferred";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Heading } from "@/components/ui/typography";
import {
  periodRangeFor,
  type Period,
} from "@/lib/finance/period";
import {
  buildDayMap,
  cadenceMonthOf,
  type DayEntry,
  type DragPayload,
} from "@/lib/finance/plan-calendar-model";
import { RESCHEDULE_MARGIN_MONTHS, rescheduleWithinReach } from "@/lib/finance/schedule";
import { projectedDebtPayments } from "@/lib/finance/debt-payments";
import type {
  FinancePlanDebt,
  FinancePlanExpense,
  FinancePlanIncome,
  FinancePlanWithLines,
  Projection,
} from "@/types/finance";
import type { DeleteLineOverrideData, LineOverrideData } from "@/schemas/finance";
import {
  dateFromDay,
  formatDay,
  formatDayRange,
  formatMonthLong,
  localDayOf,
  localDayToUtc,
  utcDayToLocal,
} from "@/lib/utils/date";

import type { DebtFormValues } from "./debt-form-dialog";
import type { LineFormValues } from "./line-form-dialog";
import { CalendarCell, DayAgenda } from "./plan-calendar-cell";
import { useCalendarMoves } from "./use-calendar-moves";

const loadLineForm = (): Promise<typeof import("./line-form-dialog")> =>
  import("./line-form-dialog");
const loadDebtForm = (): Promise<typeof import("./debt-form-dialog")> =>
  import("./debt-form-dialog");
const loadForms = (): Promise<unknown> => Promise.all([loadLineForm(), loadDebtForm()]);
const LineFormDialog = deferred(() => loadLineForm().then((mod) => mod.LineFormDialog));
const DebtFormDialog = deferred(() => loadDebtForm().then((mod) => mod.DebtFormDialog));

/** The mutation callbacks reject on failure, having already reported it. */
type PlanCalendarProps = {
  plan: FinancePlanWithLines;
  /** The reader's today (UTC midnight of their day), decided on the server. */
  today: Date;
  /** The plan page's headline (net worth + the view switcher), drawn above the
   *  calendar's own controls so every view opens the same way. */
  header?: React.ReactNode;
  /** The projections behind the page (calibrated first, then the plan as
   *  written for earlier dates): debt chips show the payment they made. */
  projections?: readonly Projection[];
  onAddIncome: (input: LineFormValues) => Promise<void>;
  onAddExpense: (input: LineFormValues) => Promise<void>;
  onUpdateIncome: (id: string, input: LineFormValues) => Promise<void>;
  onUpdateExpense: (id: string, input: LineFormValues) => Promise<void>;
  onUpdateDebt: (id: string, input: DebtFormValues) => Promise<void>;
  onUpsertOverride: (input: LineOverrideData) => Promise<void>;
  onDeleteOverride: (input: DeleteLineOverrideData) => Promise<void>;
};

type DialogState =
  | { kind: "none" }
  | { kind: "add"; side: "income" | "expense"; date: string }
  | { kind: "edit-income"; income: FinancePlanIncome }
  | { kind: "edit-expense"; expense: FinancePlanExpense }
  | { kind: "edit-debt"; debt: FinancePlanDebt };

/** One shared empty list, so an empty day's memoised cell sees the same prop. */
const NO_ENTRIES: DayEntry[] = [];

export function PlanCalendar({
  plan,
  today,
  header,
  projections = [],
  onAddIncome,
  onAddExpense,
  onUpdateIncome,
  onUpdateExpense,
  onUpdateDebt,
  onUpsertOverride,
  onDeleteOverride,
}: PlanCalendarProps): React.ReactElement {
  // Open on the current period — the most actionable view ("what's happening
  // this month?").
  // The cursor is a DAY inside the period to show. It used to be the 1st of the
  // month, which with an anchor day > 1 always belongs to the PREVIOUS period —
  // the calendar opened one period back and "Today" led there too.
  // The reader's day comes from the server, never from `new Date()`: this
  // component server-renders, and the server's UTC day is tomorrow every
  // evening west of Greenwich, which fails hydration.
  const todayTime = today.getTime();
  const todayMonth = useMemo(() => {
    return utcDayToLocal(new Date(todayTime));
  }, [todayTime]);
  const [cursor, setCursor] = useState<Date>(todayMonth);
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const forms = useDeferredMount(loadForms, dialog.kind !== "none");
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  // A narrow calendar is a month to pick a day from, with that day's entries
  // listed under it: a 45px cell cannot hold a name and an amount.
  const [pickedDay, setPickedDay] = useState<string>(() => localDayOf(todayMonth));
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);

  // Period anchor day. 0 (feature disabled) collapses to day=1 — calendar
  // months.
  const anchorDay =
    plan.confirmationDayOfMonth > 0 ? plan.confirmationDayOfMonth : 1;

  // The confirmation-day-anchored period on screen (day N → day N-1 of next
  // month).
  // `periodRangeFor` works in UTC; everything below (the week grid and
  // the muted test) works in LOCAL days. Convert once here, or a
  // negative-offset zone shifts the whole period a day early and the period's
  // last day renders greyed out.
  const currentRange = useMemo<Period>(() => {
    const r = periodRangeFor(
      localDayToUtc(cursor),
      anchorDay
    );
    return { start: utcDayToLocal(r.start), end: utcDayToLocal(r.end) };
  }, [cursor, anchorDay]);

  const { optimisticPlan, applyMoveAll, applyJustThisMonth, handleSkipMonth, handleResetMonth } =
    useCalendarMoves(plan, {
      onUpdateIncome,
      onUpdateExpense,
      onUpdateDebt,
      onUpsertOverride,
      onDeleteOverride,
    });
  // Stashed drag → AlertDialog → user picks "Move all" / "Just this month".
  const [pendingDrop, setPendingDrop] = useState<{
    payload: DragPayload;
    targetKey: string;
  } | null>(null);

  // Keyed on the range's timestamps: the Date objects themselves are new on
  // every render, which rebuilt the grid (and the day map under it) on every
  // drag-over.
  const rangeStartMs = currentRange.start.getTime();
  const rangeEndMs = currentRange.end.getTime();
  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(new Date(rangeStartMs), { weekStartsOn: 0 }),
        end: endOfWeek(new Date(rangeEndMs), { weekStartsOn: 0 }),
      }),
    [rangeStartMs, rangeEndMs]
  );

  // dayMap reads from the OPTIMISTIC snapshot so the calendar
  // surface updates instantly on user actions, before the server roundtrip.
  // Handler closures below still read `plan.*` (canonical) when looking up
  // the parent record being acted on.
  // Debt chips read the payments the projection made (see
  // `projectedDebtPayments`), so the calendar shows the capped final payment,
  // the percent-of-balance minimum, and nothing once a debt is paid off.
  const debtPayments = useMemo(() => projectedDebtPayments(projections), [projections]);

  const dayMap = useMemo(
    () => buildDayMap(days, optimisticPlan, debtPayments),
    [days, optimisticPlan, debtPayments]
  );

  const monthLabel = formatDayRange(currentRange.start, currentRange.end);

  // The save failures propagate: the dialog stays open, and the caller has
  // already toasted.
  const handleAdd = async (values: LineFormValues) => {
    if (dialog.kind !== "add") return;
    if (dialog.side === "income") await onAddIncome(values);
    else await onAddExpense(values);
  };

  const handleEditIncome = async (values: LineFormValues) => {
    if (dialog.kind !== "edit-income") return;
    await onUpdateIncome(dialog.income.id, values);
  };

  const handleEditExpense = async (values: LineFormValues) => {
    if (dialog.kind !== "edit-expense") return;
    await onUpdateExpense(dialog.expense.id, values);
  };

  const handleEditDebt = async (values: DebtFormValues) => {
    if (dialog.kind !== "edit-debt") return;
    await onUpdateDebt(dialog.debt.id, values);
  };

  const openEditFor = useCallback(
    (entry: Pick<DayEntry, "side" | "id">) => {
      if (entry.side === "income") {
        const income = plan.incomes.find((i) => i.id === entry.id);
        if (income) setDialog({ kind: "edit-income", income });
      } else if (entry.side === "expense") {
        const expense = plan.expenses.find((e) => e.id === entry.id);
        if (expense) setDialog({ kind: "edit-expense", expense });
      } else {
        const debt = plan.debts.find((d) => d.id === entry.id);
        if (debt) setDialog({ kind: "edit-debt", debt });
      }
    },
    [plan.incomes, plan.expenses, plan.debts]
  );

  // Drag-end dispatcher. one-time → just move (no prompt needed). recurring
  // → stash the pending drop and let the AlertDialog ask the user whether to
  // change the whole schedule or just this month.
  const handleDrop = useCallback(
    (targetKey: string, payload: DragPayload) => {
      // No-op when the chip is dropped back on its own cell — nothing to ask
      // about and nothing to save. Avoids the prompt flashing for accidental
      // grip-drops that don't actually move the chip.
      if (payload.sourceDate === targetKey) return;
      let isRecurring = false;
      if (payload.side === "income") {
        const inc = plan.incomes.find((i) => i.id === payload.id);
        if (!inc) return;
        isRecurring = inc.kind === "recurring";
      } else if (payload.side === "expense") {
        const exp = plan.expenses.find((e) => e.id === payload.id);
        if (!exp) return;
        isRecurring = exp.kind === "recurring";
      } else {
        isRecurring = true;
      }
      if (!isRecurring) {
        applyMoveAll(targetKey, payload);
        return;
      }
      setPendingDrop({ payload, targetKey });
    },
    [plan.incomes, plan.expenses, applyMoveAll]
  );

  // Stable per-cell handlers that take the cell's key, so a memoised cell only
  // re-renders when its own props change — not on every drag-over elsewhere.
  // A day picked in another period is not on screen: fall back to the first
  // day of the one that is.
  const selectedDay = days.some((day) => localDayOf(day) === pickedDay)
    ? pickedDay
    : localDayOf(new Date(rangeStartMs));

  const toggleExpand = useCallback(
    (key: string) => setExpandedDay((prev) => (prev === key ? null : key)),
    []
  );
  const openAdd = useCallback(
    (side: "income" | "expense", key: string) =>
      setDialog({ kind: "add", side, date: key }),
    []
  );
  const skipMonthFor = useCallback(
    (entry: DayEntry) => handleSkipMonth(entry.side, entry.id, entry.cadenceMonth),
    [handleSkipMonth]
  );
  const resetMonthFor = useCallback(
    (entry: DayEntry) => handleResetMonth(entry.side, entry.id, entry.cadenceMonth),
    [handleResetMonth]
  );
  const dropOn = useCallback(
    (key: string, payload: DragPayload) => {
      setDragOverDay(null);
      handleDrop(key, payload);
    },
    [handleDrop]
  );
  const dragEnterCell = useCallback((key: string) => setDragOverDay(key), []);
  const dragLeaveCell = useCallback(
    (key: string) => setDragOverDay((prev) => (prev === key ? null : prev)),
    []
  );

  return (
    // A named container: the cells switch between a compact pill (narrow
    // calendar — a phone, a tablet beside the app sidebar) and the full chip
    // by the CALENDAR's width, not the viewport's. At 390px a cell is ~45px
    // wide and the full chip (grip, name, amount, menu) spilled into the
    // neighbouring days.
    <Card className="@container/cal xl:h-full" onPointerEnter={forms.warm} onFocus={forms.warm}>
      <CardHeader className="gap-3">
        {header}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous period"
              onClick={() => {
                const prevDay = new Date(currentRange.start);
                prevDay.setUTCDate(prevDay.getUTCDate() - 1);
                setCursor(prevDay);
              }}
            >
              <ChevronLeft />
            </Button>
            <Heading
              level="h6"
              as="h2"
              aria-live="polite"
              className="min-w-0 text-center sm:min-w-40"
            >
              {monthLabel}
            </Heading>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next period"
              onClick={() => {
                const nextDay = new Date(currentRange.end);
                nextDay.setUTCDate(nextDay.getUTCDate() + 1);
                setCursor(nextDay);
              }}
            >
              <ChevronRight />
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCursor(todayMonth)}
          >
            Today
          </Button>
        </div>
      </CardHeader>

      {/* Narrow: the card's 24px gutters cost a seventh of a cell each. */}
      <CardContent className="flex flex-col gap-3 px-3 @2xl/cal:px-6 xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
        <div
          aria-hidden="true"
          className="grid grid-cols-7 gap-1 text-center text-2xs font-medium text-muted-foreground"
        >
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        {/* The weeks share whatever height the panel leaves (equal rows), so a
            short month fills the card instead of ending above its bottom. */}
        <div className="grid grid-cols-7 gap-1 xl:min-h-0 xl:flex-1 xl:auto-rows-fr">
          {days.map((day) => {
            const key = localDayOf(day);
            const entries = dayMap.get(key) ?? NO_ENTRIES;
            const muted = day < currentRange.start || day > currentRange.end;
            // Highlight the configured confirmation day in each rendered
            // calendar month — clamped to month-end so day-31 in February
            // shows on Feb 28/29.
            const lastDayOfMonth = new Date(
              day.getFullYear(),
              day.getMonth() + 1,
              0
            ).getDate();
            const clampedAnchor = Math.min(anchorDay, lastDayOfMonth);
            const isAnchor =
              plan.confirmationDayOfMonth > 0 &&
              day.getDate() === clampedAnchor;
            return (
              <CalendarCell
                key={key}
                day={day}
                isoKey={key}
                entries={entries}
                muted={muted}
                isCurrent={isSameDay(day, todayMonth)}
                isAnchor={isAnchor}
                isExpanded={expandedDay === key}
                isSelected={selectedDay === key}
                onSelect={setPickedDay}
                isDragOver={dragOverDay === key}
                onToggleExpand={toggleExpand}
                onAdd={openAdd}
                onEditEntry={openEditFor}
                onSkipMonth={skipMonthFor}
                onResetMonth={resetMonthFor}
                onDropEntry={dropOn}
                onDragEnterCell={dragEnterCell}
                onDragLeaveCell={dragLeaveCell}
              />
            );
          })}
        </div>

        <DayAgenda
          isoKey={selectedDay}
          entries={dayMap.get(selectedDay) ?? NO_ENTRIES}
          onAdd={openAdd}
          onEdit={openEditFor}
          onSkipMonth={skipMonthFor}
          onResetMonth={resetMonthFor}
        />
      </CardContent>

      {forms.mounted && (
        <>
          <LineFormDialog
            open={dialog.kind === "add"}
            onOpenChange={(o) => (o ? null : setDialog({ kind: "none" }))}
            variant={dialog.kind === "add" ? dialog.side : "income"}
            defaultDate={dialog.kind === "add" ? dialog.date : undefined}
            initial={
              dialog.kind === "add"
                ? { kind: "one_time", date: dialog.date }
                : undefined
            }
            onSubmit={handleAdd}
          />

          <LineFormDialog
            open={dialog.kind === "edit-income"}
            onOpenChange={(o) => (o ? null : setDialog({ kind: "none" }))}
            variant="income"
            initial={dialog.kind === "edit-income" ? dialog.income : undefined}
            onSubmit={handleEditIncome}
          />

          <LineFormDialog
            open={dialog.kind === "edit-expense"}
            onOpenChange={(o) => (o ? null : setDialog({ kind: "none" }))}
            variant="expense"
            initial={dialog.kind === "edit-expense" ? dialog.expense : undefined}
            onSubmit={handleEditExpense}
          />

          <DebtFormDialog
            open={dialog.kind === "edit-debt"}
            onOpenChange={(o) => (o ? null : setDialog({ kind: "none" }))}
            initial={dialog.kind === "edit-debt" ? dialog.debt : undefined}
            onSubmit={handleEditDebt}
          />
        </>
      )}

      <MoveRecurringPrompt
        pending={pendingDrop}
        onCancel={() => setPendingDrop(null)}
        onMoveAll={() => {
          if (!pendingDrop) return;
          const drop = pendingDrop;
          setPendingDrop(null);
          applyMoveAll(drop.targetKey, drop.payload);
        }}
        onJustThisMonth={() => {
          if (!pendingDrop) return;
          const drop = pendingDrop;
          setPendingDrop(null);
          applyJustThisMonth(drop.targetKey, drop.payload);
        }}
        onEditDetails={() => {
          // Drop the pending drag and route the user straight to the parent
          // edit dialog so they can configure recurrence + amount in full
          // instead of choosing one of the canned drop semantics.
          if (!pendingDrop) return;
          const { payload } = pendingDrop;
          setPendingDrop(null);
          openEditFor(payload);
        }}
      />
    </Card>
  );
}

// Prompt the user when a recurring entry is dragged: change the schedule for
// every month going forward, override just this month, or punt to the full
// edit dialog for everything else (amount-only override, recurrence-model
// changes, etc.). "Just this month" moves only the dragged occurrence — to any
// day, in another month too — and is disabled only beyond the resolver's
// reach (`rescheduleWithinReach`).
function MoveRecurringPrompt({
  pending,
  onCancel,
  onMoveAll,
  onJustThisMonth,
  onEditDetails,
}: {
  pending: { payload: DragPayload; targetKey: string } | null;
  onCancel: () => void;
  onMoveAll: () => void;
  onJustThisMonth: () => void;
  onEditDetails: () => void;
}) {
  const sourceDate = pending ? dateFromDay(pending.payload.sourceDate) : null;
  const targetDate = pending ? dateFromDay(pending.targetKey) : null;
  const cadenceMonth = pending ? cadenceMonthOf(pending.payload) : null;
  const cadenceDate = cadenceMonth ? dateFromDay(cadenceMonth) : null;
  const withinReach =
    !!pending && !!cadenceMonth && rescheduleWithinReach(cadenceMonth, pending.targetKey);

  return (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(o) => (o ? null : onCancel())}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Move this entry</AlertDialogTitle>
          <AlertDialogDescription>
            {targetDate && sourceDate ? (
              <>
                From <strong>{formatDay(sourceDate)}</strong> to{" "}
                <strong>{formatDay(targetDate)}</strong>. Pick the simplest
                action below, or open <em>Edit details</em> to tweak amount,
                recurrence type and start/end window.
                {cadenceDate && (
                  <>
                    {" "}
                    <em>Just this month</em> moves only{" "}
                    {formatMonthLong(cadenceDate)}&apos;s occurrence.
                  </>
                )}
              </>
            ) : (
              "Pick an action, or open Edit details for the full form."
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-2">
          <AlertDialogCancel className="sm:mr-auto">Cancel</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={onEditDetails}>
            Edit details…
          </AlertDialogAction>
          {withinReach ? (
            <AlertDialogAction variant="secondary" onClick={onJustThisMonth}>
              Just this month
            </AlertDialogAction>
          ) : (
            // A disabled button gets no pointer or focus events, so the
            // explanation hangs off a focusable wrapper.
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="inline-flex rounded-md">
                  <AlertDialogAction variant="secondary" disabled className="w-full">
                    Just this month
                  </AlertDialogAction>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                A single occurrence can move at most {RESCHEDULE_MARGIN_MONTHS} months from its
                own month
              </TooltipContent>
            </Tooltip>
          )}
          <AlertDialogAction onClick={onMoveAll}>Move all</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
