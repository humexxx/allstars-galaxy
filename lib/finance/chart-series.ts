import type { PlanSummary, Projection, TodayState } from "@/types/finance";
import { UTC_MONTH_YEAR } from "@/lib/utils/date";
import { moneySign } from "@/lib/utils/format";

import { nextPeriodStart, periodIndexForDate, periodStartFor } from "./period";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** One real recorded snapshot (from `getRecentMonthlySnapshots`). */
export type PlanHistoryPoint = {
  date: Date;
  savings: number;
  investments: number;
  totalDebt: number;
  receivables?: number;
  /** The portfolio inside `netWorth`; absent on snapshots older than 0062. */
  portfolioValue?: number | null;
  netWorth: number;
  /** Owed to the investors on the point's day; already off `netWorth`. */
  portfolioClaims?: number;
  /** The trading account on the point's day; inside `netWorth`. */
  tradingValue?: number;
  /** Written by a confirmation: the user's own figures. */
  confirmed?: boolean;
};

/**
 * One point on a plan's timeline: the balances ON its date. The past and the
 * future are checkpoints on the anchor day — the day a period closes and the
 * next one opens, the day the user confirms — and today sits between them on
 * its own day. With anchor day 5, Oct 5 is October's checkpoint, the dot
 * after Nov 5 is today, and Dec 5 is the close still ahead.
 *
 * Points used to be dated at the START of the period whose close they held, so
 * the dot under "Oct" was Nov 5 and today stood in for December's close: the
 * month October was confirmed in showed November's figures.
 * `savings` / `totalDebt` / `investments` ride along for tooltips and
 * dialogs; only `netWorth` is plotted.
 */
export type ChartPoint = {
  date: Date;
  netWorth: number;
  savings?: number;
  totalDebt?: number;
  investments?: number;
  /** Owed to the user, inside `netWorth`; the dashboard draws it apart. */
  receivables?: number;
  /** The portfolio inside `netWorth`, when it was recorded. */
  portfolioValue?: number | null;
  /** Owed to the investors whose money is in the portfolio; off `netWorth`. */
  portfolioClaims?: number;
  /** The trading account's balance; inside `netWorth`. */
  tradingValue?: number;
  /** A period the user never confirmed: kept on the axis, its figures read
   *  straight across from the points either side (see `fillSkippedPeriods`). */
  skipped?: boolean;
  /** Set on a confirmation made after its period opened: the period's first
   *  day. The point sits on the day the user confirmed, and whatever names or
   *  joins points by period reads this instead of `date`. */
  period?: Date;
};

function effAnchor(anchorDay: number): number {
  return anchorDay > 0 ? anchorDay : 1;
}

/** The day before `date`: the last day of the period a checkpoint closes. */
export function dayBefore(date: Date): Date {
  return new Date(date.getTime() - MS_PER_DAY);
}

/** The day a checkpoint stands for by period: see `ChartPoint.period`. */
export function periodDayOf(point: Pick<ChartPoint, "date" | "period">): Date {
  return point.period ?? point.date;
}

/**
 * Real snapshots as checkpoints, one per period. A confirmation wins its
 * period and sits on the day it was made: confirmed three days after the cut,
 * its balances are that day's, not the cut's. Any other row is dated at the
 * period's first day (the earliest one wins, since the cron's later rows
 * already carry the period's own payments). Oldest first.
 */
export function historyToCheckpoints(
  history: readonly PlanHistoryPoint[],
  anchorDay: number
): ChartPoint[] {
  const a = effAnchor(anchorDay);
  const byPeriod = new Map<number, PlanHistoryPoint>();
  for (const h of history) {
    const key = periodStartFor(h.date, a).getTime();
    const kept = byPeriod.get(key);
    if (kept?.confirmed) continue;
    if (!kept || h.confirmed || h.date < kept.date) byPeriod.set(key, h);
  }
  return [...byPeriod.entries()]
    .sort(([a1], [b1]) => a1 - b1)
    .map(([start, h]) => ({
      ...confirmedOn(h, start),
      netWorth: h.netWorth,
      savings: h.savings,
      totalDebt: h.totalDebt,
      investments: h.investments,
      receivables: h.receivables,
      portfolioValue: h.portfolioValue ?? null,
      portfolioClaims: h.portfolioClaims,
      tradingValue: h.tradingValue,
    }));
}

function confirmedOn(h: PlanHistoryPoint, periodStart: number): Pick<ChartPoint, "date" | "period"> {
  const day = Date.UTC(h.date.getUTCFullYear(), h.date.getUTCMonth(), h.date.getUTCDate());
  if (!h.confirmed || day <= periodStart) return { date: new Date(periodStart) };
  return { date: new Date(day), period: new Date(periodStart) };
}

/** A plan's whole timeline: real past, today, and the closes ahead. */
export type PlanTimeline = {
  points: ChartPoint[];
  /** Index of today's point (a plan that hasn't started: its first close). */
  todayIndex: number;
};

/**
 * The past and future of one plan on one axis, each point dated at the day it
 * shows (see `ChartPoint`).
 *
 * - Past: one checkpoint per period start up to today — REAL snapshots (see
 *   `historyToCheckpoints`). With none, `simulatedPast` (the plan's own
 *   forecast — only passed while the plan has no confirmation) or else the
 *   calibrated projection's own closes before today.
 * - Today: its own point, on today's date, between the period's opening and
 *   its close. It holds the opening until `alignTodayPoint` puts the
 *   day-aware position on it. On the anchor day itself it replaces that
 *   day's checkpoint.
 * - Ahead: the close of today's period and every one after, each on the day
 *   it falls (the next period's first day).
 *
 * A plan that starts after today has no past and no today point, and
 * `todayIndex` 0 on its first close; one whose horizon ended has no future and
 * `todayIndex` on its last checkpoint.
 */
export function buildPlanTimeline(
  history: readonly PlanHistoryPoint[],
  projection: Projection,
  today: Date,
  anchorDay: number = 1,
  simulatedPast?: Projection | null
): PlanTimeline {
  const months = projection.months;
  const a = effAnchor(anchorDay);
  const recorded = historyToCheckpoints(history, a).filter((p) => p.date <= today);
  if (months.length === 0) {
    return { points: recorded, todayIndex: Math.max(0, recorded.length - 1) };
  }
  const todayIdx = periodIndexForDate(months[0].date, a, today);
  const closeOf = (m: Projection["months"][number]): ChartPoint => ({
    date: nextPeriodStart(m.date, a),
    netWorth: m.netWorth,
    savings: m.savings,
    totalDebt: m.totalDebt,
    investments: m.investments,
    receivables: m.receivables,
    portfolioValue: m.portfolioValue,
    portfolioClaims: m.portfolioClaims,
    tradingValue: m.tradingValue,
  });

  if (todayIdx < 0) return { points: months.map(closeOf), todayIndex: 0 };

  let past = recorded;
  if (past.length === 0 && simulatedPast) {
    past = simulatedPast.months.map(closeOf).filter((p) => p.date <= today);
  }
  if (past.length === 0) past = months.map(closeOf).filter((p) => p.date <= today);

  if (todayIdx >= months.length) {
    return { points: past, todayIndex: Math.max(0, past.length - 1) };
  }

  const opening = past.at(-1) ?? closeOf(months[todayIdx]);
  const todayPoint: ChartPoint = { ...opening, date: today, period: undefined };
  const before = withSkippedPeriods(
    [...past.filter((p) => p.date < today), todayPoint],
    a,
    new Set(past.map((p) => periodStartFor(p.date, a).getTime()))
  ).slice(0, -1);
  const ahead = months.slice(todayIdx).map(closeOf);
  return {
    points: interpolateSkipped([...before, todayPoint, ...ahead]),
    todayIndex: before.length,
  };
}

/**
 * The period starts missing between consecutive checkpoints — periods the
 * user never confirmed — put back as `skipped` points, so the axis keeps
 * every month and the line runs straight across instead of the month
 * vanishing. Their figures are filled by `interpolateSkipped`. A period in
 * `held` has a checkpoint of its own, wherever in the period it sits.
 */
function withSkippedPeriods(
  points: readonly ChartPoint[],
  anchorDay: number,
  held: ReadonlySet<number>
): ChartPoint[] {
  const out: ChartPoint[] = [];
  points.forEach((p, i) => {
    const prev = out.at(-1);
    if (i > 0 && prev) {
      for (
        let d = nextPeriodStart(periodStartFor(prev.date, anchorDay), anchorDay);
        d < p.date;
        d = nextPeriodStart(d, anchorDay)
      ) {
        if (held.has(d.getTime())) continue;
        out.push({ date: d, netWorth: prev.netWorth, skipped: true });
      }
    }
    out.push(p);
  });
  return out;
}

const NUMERIC_FIELDS = [
  "netWorth",
  "savings",
  "totalDebt",
  "investments",
  "receivables",
  "portfolioValue",
  "portfolioClaims",
  "tradingValue",
] as const;

/**
 * Each `skipped` point's figures, read off the straight line between the
 * recorded points either side of it, by date. Run again whenever a neighbour
 * changes — `alignTodayPoint` puts today's real position on the point after
 * the last confirmation.
 */
export function interpolateSkipped(points: readonly ChartPoint[]): ChartPoint[] {
  if (!points.some((p) => p.skipped)) return points.slice();
  return points.map((p, i) => {
    if (!p.skipped) return p;
    let l = i - 1;
    while (l >= 0 && points[l].skipped) l -= 1;
    let r = i + 1;
    while (r < points.length && points[r].skipped) r += 1;
    const left = points[l];
    const right = points[r];
    // A window cut between a skipped point and its neighbour keeps the
    // figures the whole timeline gave it.
    if (!left || !right) return p;
    const t =
      (p.date.getTime() - left.date.getTime()) / (right.date.getTime() - left.date.getTime());
    const filled: ChartPoint = { date: p.date, netWorth: 0, skipped: true };
    for (const key of NUMERIC_FIELDS) {
      const a = left[key];
      const b = right[key];
      // A figure one side never recorded (an old snapshot's portfolio) is
      // unknown, not zero: leave it out rather than bend toward $0.
      if (a == null || b == null) continue;
      filled[key] = a + (b - a) * t;
    }
    return filled;
  });
}

/**
 * The chart's window onto a plan's timeline: ~25% of `horizonMonths` in
 * closed periods plus the opening of today's own (at most what exists) — on
 * 12 months Aug, Sep, Oct and Nov before a Nov 8 — then today, then closes up
 * to `horizonMonths` checkpoints in all. The chart, the End KPI and the table all read THIS
 * series, so they can't disagree on where the window ends.
 */
export function buildChartSeries(
  history: PlanHistoryPoint[],
  projection: Projection,
  horizonMonths: number,
  today: Date = new Date(),
  anchorDay: number = 1,
  simulatedPast?: Projection | null
): { points: ChartPoint[]; pastCount: number } {
  const timeline = buildPlanTimeline(history, projection, today, anchorDay, simulatedPast);
  const pastBudget = Math.max(1, Math.round(horizonMonths * 0.25)) + 1;
  const pastCount = Math.min(pastBudget, timeline.todayIndex);
  const start = timeline.todayIndex - pastCount;
  const live = timeline.points[timeline.todayIndex]?.date.getTime() === today.getTime();
  const points = timeline.points.slice(start, start + Math.max(1, horizonMonths) + (live ? 1 : 0));
  return { points, pastCount };
}

/**
 * Puts the day-aware position (`projectStateAt` for today) on the timeline's
 * today point, which otherwise holds the period's projected CLOSE. The Today
 * KPI, this dot and its tooltip then show one figure. Only for a today that
 * falls inside the horizon.
 */
export function alignTodayPoint(
  series: { points: ChartPoint[]; pastCount: number },
  today: TodayState | null,
  anchorDay: number
): { points: ChartPoint[]; pastCount: number } {
  if (!today || today.status !== "in-range") return series;
  const point = series.points[series.pastCount];
  if (!point || periodIndexForDate(point.date, effAnchor(anchorDay), today.date) !== 0) {
    return series;
  }
  const points = series.points.slice();
  points[series.pastCount] = {
    ...point,
    netWorth: today.netWorth,
    savings: today.savings,
    totalDebt: today.totalDebt,
    investments: today.investments,
    receivables: today.receivables,
    portfolioValue: today.portfolioValue,
    portfolioClaims: today.portfolioClaims,
    tradingValue: today.tradingValue,
  };
  return { points: interpolateSkipped(points), pastCount: series.pastCount };
}

/**
 * The header's Today and Next points (and the compare dialog's "from").
 * In range: the today point and the close after it. Before the plan starts
 * there is no today point on the chart — its first point is the first
 * period's CLOSE — so Today is the opening position and Next is that first
 * close (it used to skip to the second close, and the opening KPI sat beside
 * a chart whose first point showed a different figure under the same month).
 */
export function forecastKpiPoints(
  series: { points: ChartPoint[]; pastCount: number },
  today: TodayState | null
): { todayPoint: ChartPoint | undefined; nextPoint: ChartPoint | undefined } {
  if (today?.status === "before-start") {
    return {
      todayPoint: {
        date: today.periodStart,
        netWorth: today.netWorth,
        savings: today.savings,
        totalDebt: today.totalDebt,
        investments: today.investments,
      },
      nextPoint: series.points[0],
    };
  }
  return {
    todayPoint: series.points[series.pastCount],
    nextPoint: series.points[series.pastCount + 1],
  };
}

/** `alignTodayPoint` for a whole timeline. */
export function alignTimelineToday(
  timeline: PlanTimeline,
  today: TodayState | null,
  anchorDay: number
): PlanTimeline {
  const aligned = alignTodayPoint(
    { points: timeline.points, pastCount: timeline.todayIndex },
    today,
    anchorDay
  );
  return { points: aligned.points, todayIndex: timeline.todayIndex };
}

/**
 * Pure-projection window: ~25% past + ~75% future, anchored on today's
 * period (found with `periodIndexForDate`, so a non-1 anchor day lands on the
 * period that really contains today).
 */
export function computeProjectionWindow(
  projection: Projection,
  totalMonths: number,
  today: Date = new Date(),
  anchorDay: number = 1,
  /** Fixed number of past periods; omit for ~25% of the range. */
  pastMonths?: number
): {
  startIndex: number;
  count: number;
  pastCount: number;
  todayIndex: number;
} {
  const targetPast = Math.max(1, pastMonths ?? Math.round(totalMonths * 0.25));
  const base = projection.months[0]?.date;
  let projIdx = base ? periodIndexForDate(base, anchorDay, today) : 0;
  if (projIdx < 0) projIdx = 0;
  else if (projIdx > projection.months.length - 1) {
    projIdx = Math.max(0, projection.months.length - 1);
  }
  const pastCount = Math.min(targetPast, projIdx);
  const startIndex = Math.max(0, projIdx - pastCount);
  const count = Math.min(totalMonths, projection.months.length - startIndex);
  return { startIndex, count, pastCount, todayIndex: pastCount };
}

/**
 * Aligns a base plan's projection ("ghost") to a chart series by accounting
 * PERIOD, never by array index: each point reads the ghost's close of the
 * period that ends the day before it. Periods the ghost doesn't cover map to
 * null.
 */
export function mapGhostValues(
  points: readonly ChartPoint[],
  ghost: Projection,
  anchorDay: number = 1
): (number | null)[] {
  const a = effAnchor(anchorDay);
  return points.map((p) => {
    const closing = dayBefore(periodDayOf(p));
    const m = ghost.months.find((gm) => periodIndexForDate(gm.date, a, closing) === 0);
    return m ? m.netWorth : null;
  });
}

/**
 * Portfolio series aligned to a chart series: past points and today read the
 * latest recorded portfolio value on or before their day; the closes ahead
 * read the projection's portfolioValue for the period each one ends.
 */
export function mapPortfolioValues(
  points: readonly ChartPoint[],
  history: readonly { date: Date; value: number }[],
  projection: Projection,
  pastCount: number,
  anchorDay: number = 1
): (number | null)[] {
  const a = effAnchor(anchorDay);
  const closeFor = (date: Date) =>
    projection.months.find((pm) => periodIndexForDate(pm.date, a, date) === 0);
  return points.map((p, i) => {
    if (i <= pastCount) {
      let latest: number | null = null;
      for (const h of history) if (h.date <= p.date) latest = h.value;
      // Today: the position `alignTodayPoint` put on it, the same figure the
      // header and the Portfolio card read.
      if (i === pastCount) return p.portfolioValue ?? latest ?? closeFor(p.date)?.portfolioValue ?? null;
      // What the snapshot recorded, else the portfolio's own history, else
      // nothing yet: drawn from $0 where the other series start, rather than
      // the line appearing out of nowhere at today.
      return p.portfolioValue ?? latest ?? 0;
    }
    return closeFor(dayBefore(p.date))?.portfolioValue ?? null;
  });
}

/**
 * The chart's Portfolio series, the money the plan's Portfolio card adds up:
 * the plan's own investments plus the managed money's MARGIN — the positions
 * (recorded for the past, the projection's growing value ahead) less what is
 * owed to the investors — so it goes negative while the positions are worth
 * less than the promise. The plan page and the dashboard card draw this same
 * series. `withPortfolio` is the plan counting the live portfolio (and the
 * account having the Portfolio module).
 */
export function portfolioSeries(
  series: { points: readonly ChartPoint[]; pastCount: number },
  portfolioHistory: readonly { date: Date; value: number }[],
  projection: Projection,
  anchorDay: number,
  withPortfolio: boolean
): (number | null)[] {
  const { points, pastCount } = series;
  const positions = withPortfolio
    ? mapPortfolioValues(points, portfolioHistory, projection, pastCount, anchorDay)
    : null;
  return points.map((p, i) => {
    const position = positions?.[i] ?? null;
    const managed = position === null ? null : position - (p.portfolioClaims ?? 0);
    const own = p.investments ?? null;
    return managed === null && own === null ? null : (managed ?? 0) + (own ?? 0);
  });
}

// ---------- which series a chart draws ----------

/**
 * One series over the chart's whole window, or nothing: a series that holds
 * money anywhere in the window is drawn from the window's first point to its
 * last, with its zeros (and missing figures) drawn as $0; one that is zero
 * everywhere is not drawn at all. Lines used to start at the point before the
 * first money and stop at the $0 after the last, so a trading account opened
 * in October began there and a paid-off debt vanished.
 */
export function wholeSeries(values: readonly (number | null | undefined)[]): number[] | null {
  if (!values.some((v) => v != null && moneySign(v) !== 0)) return null;
  return values.map((v) => v ?? 0);
}

/** The parts a finance chart can draw beside net worth. */
export type ChartParts = {
  portfolio: number[] | null;
  trading: number[] | null;
  debt: number[] | null;
  owed: number[] | null;
};

/**
 * The parts the plan chart and the dashboard card draw (see `wholeSeries`):
 * null is a part not drawn, and so not in the legend or the tooltip either.
 * `portfolioValues` is `portfolioSeries`; Trading only for an account with the
 * module.
 */
export function chartParts(
  points: readonly Pick<ChartPoint, "totalDebt" | "receivables" | "tradingValue">[],
  portfolioValues?: readonly (number | null)[],
  { trading = false }: { trading?: boolean } = {}
): ChartParts {
  return {
    portfolio: portfolioValues ? wholeSeries(points.map((_, i) => portfolioValues[i])) : null,
    trading: trading ? wholeSeries(points.map((p) => p.tradingValue)) : null,
    debt: wholeSeries(points.map((p) => p.totalDebt)),
    owed: wholeSeries(points.map((p) => p.receivables)),
  };
}

// ---------- debt-free: one definition everywhere ----------

/**
 * Months from TODAY until the period the debt clears in (counting that
 * period): payoff in today's own period is 1, already cleared is 0. Every
 * "Debt-free in N mo" label uses this.
 */
export function debtFreeMonthsFromDate(
  payoffPeriodStart: Date,
  anchorDay: number,
  today: Date
): number {
  return Math.max(0, periodIndexForDate(today, effAnchor(anchorDay), payoffPeriodStart) + 1);
}

/** `debtFreeMonthsFromDate` for a projection; null when never within it. */
export function debtFreeMonthsFromNow(
  projection: Projection,
  today: Date = new Date()
): number | null {
  if (projection.monthsToDebtFree === null) return null;
  const payoff = projection.months[projection.monthsToDebtFree - 1]?.date;
  if (!payoff) return projection.monthsToDebtFree;
  return debtFreeMonthsFromDate(payoff, projection.plan.confirmationDayOfMonth, today);
}

export type DebtFreeStatus =
  | { kind: "no-debt" }
  | { kind: "debt-free"; date: Date }
  | { kind: "on-track"; months: number; date: Date }
  | { kind: "beyond-horizon" };

/**
 * What to say about a plan's debt. A plan whose debts all start at 0 (or has
 * none) says "No debt" — it used to fall through to "Beyond horizon".
 */
export function describeDebtFree(
  outcome: { hadDebt: boolean; debtFreeDate: Date | null },
  anchorDay: number,
  today: Date
): DebtFreeStatus {
  if (!outcome.hadDebt) return { kind: "no-debt" };
  if (!outcome.debtFreeDate) return { kind: "beyond-horizon" };
  const months = debtFreeMonthsFromDate(outcome.debtFreeDate, anchorDay, today);
  if (months === 0) return { kind: "debt-free", date: outcome.debtFreeDate };
  return { kind: "on-track", months, date: outcome.debtFreeDate };
}

/**
 * The share of the debt already paid: today's against the most the plan has
 * owed — what its debts opened with, or a higher figure its recent past shows
 * (a debt taken on later would otherwise read as negative progress). The
 * timeline alone is not enough: it holds a few months, and a debt half paid
 * over two years would measure only the last of them.
 */
export function debtPaidDown(timeline: PlanTimeline, openingDebt: number): number | null {
  const today = timeline.points[timeline.todayIndex]?.totalDebt;
  if (today === undefined) return null;
  let peak = Math.max(0, openingDebt);
  for (const point of timeline.points.slice(0, timeline.todayIndex + 1)) {
    peak = Math.max(peak, point.totalDebt ?? 0);
  }
  if (peak <= 0) return null;
  return Math.min(1, Math.max(0, 1 - today / peak));
}

/** `DebtFreeStatus` from a precomputed `PlanSummary` (rail, compare tiles). */
export function summaryDebtFree(summary: PlanSummary): DebtFreeStatus {
  if (!summary.hadDebt) return { kind: "no-debt" };
  if (summary.monthsToDebtFree === null || !summary.debtFreeDate) {
    return { kind: "beyond-horizon" };
  }
  if (summary.monthsToDebtFree === 0) return { kind: "debt-free", date: summary.debtFreeDate };
  return { kind: "on-track", months: summary.monthsToDebtFree, date: summary.debtFreeDate };
}

const DEBT_FREE_MONTH = UTC_MONTH_YEAR;

/** "Jan 2027": the payoff month, read in UTC like the projection that dated it. */
export function formatDebtFreeMonth(date: Date): string {
  return DEBT_FREE_MONTH.format(date);
}

/** "No debt" · "Debt-free" · "Debt-free in 4 mo · Jan 2027" · "Beyond horizon". */
export function formatDebtFree(status: DebtFreeStatus): string {
  switch (status.kind) {
    case "no-debt":
      return "No debt";
    case "debt-free":
      return "Debt-free";
    case "on-track":
      return `Debt-free in ${status.months} mo · ${formatDebtFreeMonth(status.date)}`;
    case "beyond-horizon":
      return "Beyond horizon";
  }
}

// ---------- plans comparison chart ----------

export type CompareSeries = {
  key: string;
  timeline: PlanTimeline;
};

export type CompareRow = {
  /** Calendar month (UTC midnight of its 1st) the row stands for. */
  month: Date;
  /** Per series: the value in that month, or null when the plan has none. */
  values: Record<string, number | null>;
};

function monthKey(d: Date): number {
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/**
 * Rows for the plans comparison chart, JOINED BY CALENDAR MONTH: each plan
 * contributes the point that falls in that month — today in its own month. (Rows used to be
 * joined by array index, so a plan that started five months later was drawn
 * five months early.) `boundary` is the row of today's month; with `months`
 * the window is `pastMonths` rows before it plus the rest up to `months`,
 * otherwise every month any plan covers.
 */
export function buildCompareRows(
  series: readonly CompareSeries[],
  metric: "netWorth" | "totalDebt",
  today: Date,
  months?: number,
  pastMonths: number = 3
): { rows: CompareRow[]; boundary: number } {
  const lookups = series.map((s) => {
    const map = new Map<number, number>();
    const set = (p: ChartPoint): void => {
      const v = metric === "netWorth" ? p.netWorth : p.totalDebt ?? 0;
      map.set(monthKey(periodDayOf(p)), Number(v.toFixed(2)));
    };
    // Today shares its month with that month's checkpoint and wins it.
    s.timeline.points.forEach((p, i) => i !== s.timeline.todayIndex && set(p));
    const now = s.timeline.points[s.timeline.todayIndex];
    if (now) set(now);
    return { key: s.key, map };
  });
  const allKeys = lookups.flatMap((l) => [...l.map.keys()]);
  if (allKeys.length === 0) return { rows: [], boundary: -1 };

  const todayKey = monthKey(today);
  let startKey: number;
  let endKey: number;
  if (months) {
    startKey = todayKey - pastMonths;
    endKey = startKey + months - 1;
  } else {
    startKey = Math.min(...allKeys);
    endKey = Math.max(...allKeys);
  }

  const rows: CompareRow[] = [];
  for (let k = startKey; k <= endKey; k++) {
    const values: Record<string, number | null> = {};
    for (const l of lookups) values[l.key] = l.map.get(k) ?? null;
    rows.push({ month: new Date(Date.UTC(Math.floor(k / 12), k % 12, 1)), values });
  }
  const boundary = todayKey >= startKey && todayKey <= endKey ? todayKey - startKey : -1;
  return { rows, boundary };
}

const TICK_STEPS = [1, 2, 3, 6, 12, 24, 60] as const;

/**
 * X-axis ticks for month rows, on calendar boundaries: every `step` months
 * counted from January (so a 6-month step reads Jan / Jul every year), with
 * the smallest step that keeps the count within `maxTicks`. Recharts' own
 * thinning forced the last month in, so the final gap was uneven ("Aug 28,
 * Dec 28" after a run of 3-month steps). Exported for tests.
 */
export function calendarTicks(months: readonly Date[], maxTicks: number): number[] {
  if (months.length === 0) return [];
  const limit = Math.max(2, Math.floor(maxTicks));
  for (const step of TICK_STEPS) {
    const picked: number[] = [];
    months.forEach((m, i) => {
      if (m.getUTCMonth() % step === 0 && (step < 12 || m.getUTCMonth() === 0)) picked.push(i);
    });
    // A step longer than a year counts whole years from the first January.
    const ticks =
      step > 12
        ? picked.filter((_, k) => k % (step / 12) === 0)
        : picked;
    if (ticks.length <= limit && ticks.length > 0) return ticks;
  }
  return [0];
}

// ---------- milestones ----------

function monthsBetweenDates(a: Date, b: Date): number {
  return (
    (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
  );
}

/**
 * First crossing of each milestone along a series: `x` is the fractional
 * point index (for placing the marker between points) and `monthsFromToday`
 * the distance from the today point in CALENDAR months, interpolated between
 * the two points' dates — so a gap in the recorded past (two points a
 * quarter apart) still counts three months, not one step.
 */
export function milestoneCrossings(
  points: readonly { date: Date; value: number }[],
  todayIndex: number,
  milestones: readonly number[]
): { x: number; milestone: number; monthsFromToday: number }[] {
  const out: { x: number; milestone: number; monthsFromToday: number }[] = [];
  const todayDate = points[Math.min(Math.max(0, todayIndex), points.length - 1)]?.date;
  if (!todayDate) return out;
  for (const m of milestones) {
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1].value;
      const curr = points[i].value;
      if (
        (prev < m && curr >= m) ||
        (prev > m && curr <= m) ||
        // Starting exactly on the milestone (0 is the common case) counts.
        (i === 1 && prev === m)
      ) {
        const span = curr - prev;
        const t = Math.max(0, Math.min(1, span === 0 ? 0 : (m - prev) / span));
        const from = points[i - 1].date;
        const monthsFromToday =
          monthsBetweenDates(todayDate, from) + t * monthsBetweenDates(from, points[i].date);
        out.push({ x: i - 1 + t, milestone: m, monthsFromToday });
        break;
      }
    }
  }
  return out;
}
