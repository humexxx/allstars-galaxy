import { describeDebtFree, formatDebtFree } from "@/lib/finance/chart-series";
import { periodIndexForDate, periodRangeFor } from "@/lib/finance/period";
import { planStartDate } from "@/lib/finance/projection";
import { owedAfter, owedRepayments } from "@/lib/finance/receivables";
import { planOccurrences } from "@/lib/finance/schedule";
import { UTC_MONTH_YEAR, UTC_MONTH_YEAR_LONG, UTC_SHORT_DAY, formatDay, formatProjectionMonth } from "@/lib/utils/date";
import type { FinancePlanWithLines, Projection, ProjectionMonth, TodayState } from "@/types/finance";

/** Figures for one accounting period, previewed in the sidebar for a point
 *  picked on the chart. Health/surplus derive from these, so they're not stored. */
export type PeriodFigures = {
  /** Chip label, e.g. "Apr 2026". */
  label: string;
  income: number;
  livingExpenses: number;
  minDebtPayments: number;
  totalDebt: number;
};

export type BreakdownItem = { name: string; amount: number; hint?: string };

/** The balances the confirmation dialog and the Settings form open on. */
export type ConfirmationPrefill = {
  savings: number;
  investments: number;
  debts: { debtId: string; name: string; balance: number }[];
};

/** What the plan's sidebar says about the accounting period that holds today. */
export type CurrentPeriodFigures = {
  /** Index into `projection.months` of today's period. */
  index: number;
  month: ProjectionMonth | undefined;
  /** The plan's anchor day, 1 when unset. */
  anchorDay: number;
  /** The plan's periods run anchor → anchor rather than by calendar month. */
  isPeriodMode: boolean;
  /** "Apr 5 – May 4" in period mode, null otherwise. */
  periodLabel: string | null;
  /** The confirmation dialog's header: the period window or "April 2026". */
  confirmDialogLabel: string;
  incomeLabel: string;
  /** The WHOLE period's flows: this is the period's budget, not what is left of it. */
  income: number;
  livingExpenses: number;
  minDebtPayments: number;
  /** Living expenses plus debt minimums — the health gauge's numerator. */
  fixedOutflow: number;
  /** Debt now (day-aware, the chart's today dot), not the period's close. */
  totalDebt: number;
  incomeItems: BreakdownItem[];
  expenseItems: BreakdownItem[];
  debtPaymentItems: BreakdownItem[];
  debtBalanceItems: BreakdownItem[];
  owedToYou: number;
  owedItems: BreakdownItem[];
  debtFreeLabel: string;
};

const periodDay = (d: Date): string => UTC_SHORT_DAY.format(d);

/**
 * The accounting period that contains today. `today.periodIndex` is resolved
 * by the engine (clamped into the horizon: the first period for a plan that
 * hasn't started, the last for one that ended).
 */
export function currentPeriodIndex(
  baseline: Pick<FinancePlanWithLines, "startMonth" | "confirmationDayOfMonth">,
  projection: Pick<Projection, "months">,
  today: TodayState | null,
  now: Date
): number {
  return Math.min(
    Math.max(
      0,
      today?.periodIndex ?? periodIndexForDate(baseline.startMonth, baseline.confirmationDayOfMonth, now)
    ),
    Math.max(0, projection.months.length - 1)
  );
}

/**
 * The projected position ON today. A confirmation records the balances on the
 * day it's made, so saving the pre-fill unchanged leaves the forecast exactly
 * where it was.
 */
export function confirmationPrefill(
  baseline: Pick<FinancePlanWithLines, "initialSavings" | "initialInvestments" | "debts">,
  today: TodayState | null
): ConfirmationPrefill {
  return {
    savings: today?.savings ?? parseFloat(baseline.initialSavings),
    investments: today?.investments ?? parseFloat(baseline.initialInvestments),
    debts:
      today?.debts ??
      baseline.debts.map((d) => ({
        debtId: d.id,
        name: d.name,
        balance: parseFloat(d.initialBalance),
      })),
  };
}

export function currentPeriodFigures({
  plan,
  baseline,
  projection,
  today,
  now,
}: {
  /** The plan as written: its anchor day and start month name the period. */
  plan: Pick<FinancePlanWithLines, "startMonth" | "confirmationDayOfMonth">;
  /** The calibrated plan whose lines the period's breakdowns list. */
  baseline: FinancePlanWithLines;
  projection: Projection;
  today: TodayState | null;
  now: Date;
}): CurrentPeriodFigures {
  const index = currentPeriodIndex(baseline, projection, today, now);
  const month = projection.months[index];
  const income = month?.income ?? 0;
  const livingExpenses = month?.expenses ?? 0;
  const minDebtPayments = month?.scheduledDebtPayments ?? 0;

  const anchorDay = plan.confirmationDayOfMonth > 0 ? plan.confirmationDayOfMonth : 1;
  const isPeriodMode = plan.confirmationDayOfMonth > 1;
  const monthDate = month?.date ?? new Date(plan.startMonth);
  const period = periodRangeFor(monthDate, anchorDay);
  const periodLabel = isPeriodMode ? `${periodDay(period.start)} – ${periodDay(period.end)}` : null;

  // The SAME occurrences the engine counted for this period (overrides
  // applied — skipped lines are gone, amounts swapped, moved dates honoured,
  // a line hitting twice listed twice), so each list adds up to its figure.
  const occurrences = planOccurrences(baseline, period.start, period.end);
  const occurrenceItems = (side: "income" | "expense"): BreakdownItem[] =>
    occurrences
      .filter((o) => o.side === side)
      .map((o) => ({
        name: o.name,
        amount: o.amount ?? 0,
        hint: o.moved ? `${periodDay(o.date)} · moved` : periodDay(o.date),
      }));

  // Each payment the engine made this period, on its day, at the amount
  // actually paid (capped at the balance).
  const debtPaymentItems = (month?.debts ?? [])
    .flatMap((d) => d.payments.map((p) => ({ name: d.name, amount: p.amount, date: p.date })))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map((p) => ({ name: p.name, amount: p.amount, hint: periodDay(p.date) }));

  const owedItems = baseline.incomes
    .filter((l) => l.owedToMe)
    .map((l) => ({
      name: l.name,
      amount: owedAfter(
        owedRepayments(
          { startMonth: new Date(baseline.startMonth), incomes: [l], overrides: baseline.overrides },
          planStartDate(baseline)
        ),
        now
      ),
      hint:
        l.kind === "one_time"
          ? l.date
            ? formatDay(l.date)
            : undefined
          : l.endDate
            ? `until ${formatDay(l.endDate)}`
            : undefined,
    }))
    .filter((i) => i.amount > 0);

  return {
    index,
    month,
    anchorDay,
    isPeriodMode,
    periodLabel,
    confirmDialogLabel: periodLabel ?? UTC_MONTH_YEAR_LONG.format(monthDate),
    incomeLabel: isPeriodMode ? "Period income" : "Monthly income",
    income,
    livingExpenses,
    minDebtPayments,
    fixedOutflow: livingExpenses + minDebtPayments,
    totalDebt: today?.totalDebt ?? month?.totalDebt ?? 0,
    incomeItems: occurrenceItems("income"),
    expenseItems: occurrenceItems("expense"),
    debtPaymentItems,
    debtBalanceItems: (today?.debts ?? month?.debts ?? []).map((d) => ({ name: d.name, amount: d.balance })),
    owedToYou: today?.receivables ?? 0,
    owedItems,
    debtFreeLabel: formatDebtFree(describeDebtFree(projection, anchorDay, now)),
  };
}

/**
 * Each chart point's period figures. Flows come from the projection month
 * sharing the point's period — the calibrated one first, falling back to the
 * plan as written for periods before the calibration start. Debt prefers the
 * point's own value (the REAL snapshot balance for past points).
 */
export function pointPeriodFigures(
  points: readonly { date: Date; totalDebt?: number | null }[],
  projection: Pick<Projection, "months">,
  pastProjection: Pick<Projection, "months">,
  anchorDay: number
): (PeriodFigures | null)[] {
  const effAnchor = anchorDay > 0 ? anchorDay : 1;
  return points.map((p) => {
    const inSamePeriod = (m: { date: Date }): boolean => periodIndexForDate(m.date, effAnchor, p.date) === 0;
    const m = projection.months.find(inSamePeriod) ?? pastProjection.months.find(inSamePeriod);
    if (!m) return null;
    return {
      // UTC: projection dates are UTC midnights.
      label: UTC_MONTH_YEAR.format(p.date),
      income: m.income,
      livingExpenses: m.expenses,
      minDebtPayments: m.scheduledDebtPayments,
      totalDebt: p.totalDebt ?? m.totalDebt,
    };
  });
}

/** "In 6 months", "In 12 months", "In 2 years". */
export function horizonMonthsLabel(months: number): string {
  return months % 12 === 0 && months > 12 ? `In ${months / 12} years` : `In ${months} months`;
}

/** Where the chart's horizon ends: "In 12 months", or "By May ’36" when the plan ends first. */
export function horizonLabel(
  projection: Pick<Projection, "months">,
  currentIndex: number,
  horizonMonths: number
): string {
  const last = projection.months.length - 1;
  if (currentIndex + horizonMonths > last && last >= 0) {
    return `By ${formatProjectionMonth(projection.months[last].date)}`;
  }
  return horizonMonthsLabel(horizonMonths);
}

/** The projected month at the end of the horizon, never past the plan's last. */
export function monthAtHorizon(
  projection: Pick<Projection, "months">,
  currentIndex: number,
  horizonMonths: number
): ProjectionMonth | undefined {
  return projection.months[Math.min(projection.months.length - 1, currentIndex + horizonMonths)];
}
