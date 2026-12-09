"use client";

import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import {
  buildCompareRows,
  calendarTicks,
  chartParts,
  milestoneCrossings,
  periodDayOf,
  wholeSeries,
  type PlanTimeline,
} from "@/lib/finance/chart-series";
import { DEFAULT_FINANCE_MILESTONES } from "@/lib/finance/milestones";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { niceTicks, yAxisWidth } from "@/lib/utils/chart-axis";
import {
  formatCurrency,
  formatCurrencyCompact,
  formatSignedCurrency,
  moneySign,
} from "@/lib/utils/format";
import { formatProjectionMonth } from "@/lib/utils/date";
import type { ChartConfig } from "@/types/chart";
import type { FinancePlan } from "@/types/finance";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import { dashboardSeries } from "./dashboard-finance-series";
import { splitEasedStroke, STAGGER_MS, sweepEasing, SWEEP_MS } from "./dashboard-motion";

/**
 * The parts wear the dashboard card's colours here too, so a colour means the
 * same thing on every finance chart: net worth green, the portfolio cyan,
 * debt red.
 */
const NET_WORTH = dashboardSeries("netWorth").color;
const PORTFOLIO = dashboardSeries("investments").color;
const DEBT = dashboardSeries("debt").color;
const OWED = dashboardSeries("receivables").color;
const CASH = dashboardSeries("savings").color;
const TRADING = dashboardSeries("trading").color;

// recharts types `animationEasing` as the named curves only, but its
// animator (react-smooth) takes any t → progress function.
type Easing = "ease-out";
// Floored at 0: the split curves land a hair below it at the start
// (-1.3e-9), and the area's reveal clip took that as a width, which an SVG
// <rect> refuses with a console error on every load.
const asEasing = (fn: (t: number) => number): Easing => ((t: number): number => Math.max(0, fn(t))) as unknown as Easing;

/**
 * Where a series' fade starts, as a share of the chart's height: at the
 * series' own peak. The fades span the whole chart (so a series' past and
 * projection share one shade across today); started at the chart's top
 * instead, a series far below it — debt under a growing net worth — got only
 * the faint end of its fade.
 */
function fadeStart(values: readonly (number | null | undefined)[], top: number, bottom: number): string {
  const finite = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (finite.length === 0 || top <= bottom) return "0%";
  const peak = Math.max(...finite);
  return `${Math.min(100, Math.max(0, ((top - peak) / (top - bottom)) * 100))}%`;
}

// Format projection dates in UTC — the projection generates months at UTC
// midnight, so any local timezone with a negative offset would shift the
// formatted month back a day and show e.g. "Apr" for a "May 2026" bucket.
const LONG_MONTH = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const TODAY_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** A plan point's own day: each is the balance on the anchor day ("Oct 5, 2026"). */
const POINT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** Axis month: "Nov ’26" (see `formatProjectionMonth`). */
const MONTH_FORMATTER = { format: formatProjectionMonth };


// Stable chart config — the line stroke is overridden per-plan inside the
// component so this only needs the label.
const config = {
  netWorth: { label: "Net worth", color: "var(--chart-1)" },
} satisfies ChartConfig;

// Axis ticks and milestone labels: "$350k", "$1.5M".
const formatMoneyTick = formatCurrencyCompact;

/**
 * Y-axis gutter sized to the widest tick it will draw. A fixed 40px clipped
 * the "$" off "$28.5k" on phones, and a fixed width that always fits wastes
 * plot area on a 375px card. Recharts' ticks are "nice" numbers just beyond
 * the data, which can be one glyph longer than the data's own label ("$95k"
 * vs a "$100k" tick), hence the extra glyph. ~7px per Geist glyph at text-xs
 * plus the 8px tick margin.
 */
export function yAxisWidthFor(values: readonly (number | null | undefined)[]): number {
  let widest = 1;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    widest = Math.max(widest, formatMoneyTick(v).length);
  }
  return Math.max(32, (widest + 1) * 7 + 8);
}

// Friendly distance-from-today string for milestone tooltips. Whole months
// only — fractional months feel awkward in a casual hover tip.
function formatTimeGap(monthsFromToday: number): string {
  const rounded = Math.round(monthsFromToday);
  if (rounded === 0) return "around today";
  if (rounded > 0) {
    return rounded === 1 ? "in about 1 month" : `in about ${rounded} months`;
  }
  const abs = Math.abs(rounded);
  return abs === 1 ? "1 month ago" : `${abs} months ago`;
}

// Custom Recharts label for the milestone ReferenceLines. We render the label
// inside a <foreignObject> so the trigger is an HTML <span>, not an SVG
// <text> — Radix Tooltip's asChild via Slot doesn't reliably forward pointer
// events onto SVG elements, so the hover never registered. With HTML inside
// the foreignObject, the shadcn Tooltip works natively and appears with the
// configured delayDuration (100 ms).
const LABEL_WIDTH = 80;
const LABEL_WIDTH_NARROW = 56;
const LABEL_HEIGHT = 18;
// Narrow-container threshold for the responsive chart bits (px). 640 tracks
// Tailwind's `sm` breakpoint, applied to the CHART's width, not the viewport —
// the chart also narrows inside the desktop 3/4-column layout.
const NARROW_CONTAINER = 640;
// Shared by the chart and its Y-axis width: the tick labels end
// `Y_TICK_MARGIN` short of the plot, and the left margin is room they can use.
const CHART_MARGIN = { left: 10, right: 20, top: 30, bottom: 0 };
const Y_TICK_MARGIN = 8;

// A label's text is 10px mono-ish digits: about 6px a character.
const LABEL_CHAR_PX = 6;
const LABEL_GAP_PX = 6;
const LABEL_ROW_PX = 14;

/**
 * The row each milestone label sits on, in the order given (left to right):
 * 0 beside the top of its line, 1 a row above it when the label before it on
 * row 0 is in the way, null when both rows are taken there — the line stays,
 * only its text would have been printed over another.
 */
export function milestoneLabelRows(labels: readonly { px: number; text: string }[]): (0 | 1 | null)[] {
  const rightEdge: [number, number] = [-Infinity, -Infinity];
  return labels.map(({ px, text }) => {
    const half = (text.length * LABEL_CHAR_PX) / 2;
    for (const row of [0, 1] as const) {
      if (px - half >= rightEdge[row] + LABEL_GAP_PX) {
        rightEdge[row] = px + half;
        return row;
      }
    }
    return null;
  });
}

function MilestoneLabel(props: {
  milestone: number;
  tooltip: string;
  widthPx: number;
  row: 0 | 1;
  viewBox?: { x?: number; y?: number };
}) {
  // (viewBox.x, viewBox.y) is the top of the vertical reference line. Centre
  // the label horizontally on the line and nudge it just above the top; one
  // that would land on its neighbour sits a row higher.
  const cx = props.viewBox?.x ?? 0;
  const top = (props.viewBox?.y ?? 0) - LABEL_HEIGHT - 2 - props.row * LABEL_ROW_PX;
  return (
    <foreignObject
      x={cx - props.widthPx / 2}
      y={top}
      width={props.widthPx}
      height={LABEL_HEIGHT}
      style={{ overflow: "visible" }}
    >
      <Tooltip delayDuration={100}>
        <TooltipTrigger asChild>
          {/* Focusable so the time-gap tip is reachable without a pointer. */}
          <span
            tabIndex={0}
            className="block cursor-help rounded-sm text-center text-2xs font-medium leading-none text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {formatMoneyTick(props.milestone)}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          {props.tooltip}
        </TooltipContent>
      </Tooltip>
    </foreignObject>
  );
}

// Full-precision money for the hover tooltip ("-$52,102.02"), the same form
// the sidebar beside the chart uses. The axis ticks use the compact formatter.
const formatMoneyFull = formatCurrency;

// One labelled line inside the custom tooltip: colour swatch + label on the
// left, right-aligned mono value.
function TooltipRow({
  swatch,
  label,
  value,
  valueClass,
}: {
  swatch: string;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-xs"
          style={{ backgroundColor: swatch }}
        />
        {label}
      </span>
      <span className={cn("font-mono tabular-nums text-foreground", valueClass)}>
        {value}
      </span>
    </div>
  );
}

type ChartRow = {
  idx: number;
  monthLabel: string;
  /** Tooltip title — the month, or the today label on today's point. */
  tooltipLabel: string;
  pastValue: number | null;
  futureValue: number | null;
  rawValue: number;
  /** See `ChartPoint.skipped`. */
  skipped?: boolean;
  savings?: number;
  /** The trading account's balance; inside net worth. */
  tradingValue?: number;
  totalDebt?: number;
  investments?: number;
  /** Base plan's net worth at this period (scenario ghost line). */
  ghostValue: number | null;
  /** Portfolio series, split past/future like the net-worth line. */
  portfolioPast: number | null;
  portfolioFuture: number | null;
  portfolioRaw: number | null;
  /** Debt still owed, split past/future: it falls to zero as it is paid. */
  debtPast: number | null;
  debtFuture: number | null;
  /** Still owed to the user, inside net worth; split past/future like debt. */
  receivables?: number;
  owedPast: number | null;
  owedFuture: number | null;
  /** The trading account, split past/future like the portfolio. */
  tradingPast: number | null;
  tradingFuture: number | null;
};

// Custom tooltip. The past (solid) and future (dashed) series OVERLAP at the
// boundary index (today) to keep the line continuous, so that point would show
// "Net worth" twice with the default content. We instead read the underlying
// data row ONCE and render: Net worth always, and every part the chart draws
// (see `chartParts`), $0 included, so a debt paid off reads as reaching zero.
function PointTooltip(props: {
  active?: boolean;
  payload?: Array<{ value: number | null; payload: ChartRow }>;
  lineColor: string;
  ghostLabel?: string;
}) {
  const { active, payload, lineColor, ghostLabel } = props;
  if (!active || !payload?.length) return null;
  const row = payload.find((p) => p?.value != null)?.payload;
  if (!row) return null;

  // The plotted portfolio line already holds what the Portfolio card adds up
  // (the plan's own investments and the managed margin); adding the
  // investments again counted them twice.
  const portfolioTotal = row.portfolioRaw;
  const trading = row.tradingPast ?? row.tradingFuture;
  const owed = row.owedPast ?? row.owedFuture;
  const debt = row.debtPast ?? row.debtFuture;
  const ghost = row.ghostValue;
  const delta = ghost != null ? row.rawValue - ghost : null;

  return (
    <div className="grid min-w-40 gap-1.5 rounded-lg border border-border/50 bg-popover px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">{row.tooltipLabel}</div>
      <div className="grid gap-1">
        <TooltipRow
          swatch={lineColor}
          label="Net worth"
          value={formatMoneyFull(row.rawValue)}
          valueClass={row.rawValue < 0 ? "text-destructive" : "text-success"}
        />
        {/* Our own investments plus the managed margin (positions less what
            is owed to the investors): negative while the positions are worth
            less than the promise. */}
        {portfolioTotal != null && (
          <TooltipRow
            swatch={PORTFOLIO}
            label="Portfolio"
            value={formatMoneyFull(portfolioTotal)}
            valueClass={portfolioTotal < 0 ? "text-destructive" : undefined}
          />
        )}
        {trading != null && (
          <TooltipRow swatch={TRADING} label="Trading" value={formatMoneyFull(trading)} />
        )}
        {/* Never under zero (see `shownCash`). */}
        {moneySign(row.savings ?? 0) > 0 && (
          <TooltipRow swatch={CASH} label="Cash" value={formatMoneyFull(row.savings ?? 0)} />
        )}
        {owed != null && (
          <TooltipRow swatch={OWED} label="Owed to you" value={formatMoneyFull(owed)} />
        )}
        {debt != null && (
          <TooltipRow
            swatch={DEBT}
            label="Debt"
            value={formatMoneyFull(debt)}
            valueClass={moneySign(debt) > 0 ? "text-destructive" : undefined}
          />
        )}
        {ghost != null && delta != null && (
          <TooltipRow
            swatch="var(--muted-foreground)"
            label={ghostLabel ?? "Base plan"}
            value={`${formatMoneyFull(ghost)} (${formatSignedCurrency(delta)})`}
            valueClass={delta >= 0 ? "text-success" : "text-destructive"}
          />
        )}
      </div>
    </div>
  );
}

// Minimal shape of the props Recharts hands a custom `dot` renderer.
type DotRenderProps = {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: { idx?: number; skipped?: boolean };
};

// Pulsing "you are here" marker for today's point: a solid dot with an
// expanding, fading ring (SMIL — self-contained, no global CSS needed). SMIL
// ignores `prefers-reduced-motion`, so the ring is left out when it is set.
function TodayPulseDot({
  cx,
  cy,
  color,
}: {
  cx: number;
  cy: number;
  color: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <g>
      {!reducedMotion && (
        <circle cx={cx} cy={cy} r={5} fill={color} opacity={0.35}>
          <animate
            attributeName="r"
            values="5;16"
            dur="1.6s"
            repeatCount="3"
          />
          <animate
            attributeName="opacity"
            values="0.4;0"
            dur="1.6s"
            repeatCount="3"
          />
        </circle>
      )}
      <circle cx={cx} cy={cy} r={5} fill={color} />
    </g>
  );
}

type ChartPoint = {
  date: Date;
  netWorth: number;
  /** Drawn as its own falling line when any debt is in range. */
  totalDebt?: number;
  /** Owed to the user, inside `netWorth`: drawn like debt, as on the dashboard. */
  receivables?: number;
  /** Carried for the hover tooltip only. */
  investments?: number;
  savings?: number;
  tradingValue?: number;
  /** A period never confirmed: on the axis, no dot, figures interpolated. */
  skipped?: boolean;
};

type ProjectionChartProps = {
  /** Net-worth points to plot, left→right. The caller merges real snapshots
   *  (past) with the projection (future); this component just renders them. */
  points: ChartPoint[];
  /** Index marking the past/future split. Indexes before this go solid (real
   *  / historical), this index and after go dashed (forecast). */
  pastCount?: number;
  /** Plan colour token for the line; falls back to chart-1. */
  color?: string;
  /** Tailwind height class(es) for the chart container. Defaults to `h-80`;
   *  the detail page passes a taller class so the chart reads as the hero. */
  heightClass?: string;
  /** Fires with the hovered point's index (into `points`) while the pointer
   *  moves over the chart, and `null` when it leaves. Lets the page preview
   *  that period's figures elsewhere (e.g. the sidebar cards). */
  onHoverIndex?: (idx: number | null) => void;
  /** Fires with the clicked point's index: the page shows that period. Omit to
   *  leave the chart read-only (no pointer cursor). */
  onSelectIndex?: (idx: number) => void;
  /** The point the page shows, marked with a vertical line. */
  selectedIndex?: number | null;
  /** Base plan's net worth aligned per point (scenario ghost line). Nulls skip
   *  the point. Omit to render no ghost. */
  ghostValues?: (number | null)[];
  /** Tooltip label for the ghost series (the base plan's name). */
  ghostLabel?: string;
  /** Portfolio value aligned per point (its own cyan series). Nulls
   *  skip the point. Omit to render no portfolio series. */
  portfolioValues?: (number | null)[];
  /** Draw the trading account (each point's `tradingValue`) as its own
   *  series: for an account with the Trading module. */
  showTrading?: boolean;
  /** Net-worth milestones to annotate, from the user's global preference.
   *  Every one that the trajectory crosses gets a labelled reference line. */
  milestones?: readonly number[];
  /** Tooltip title for today's point ("Today · Sep 30"). That point holds the
   *  position ON today, not the period's close the Table lists under the same
   *  month, so it must not be titled with the bare month. */
  todayLabel?: string;
  /** Pulse the boundary point as "you are here". Off for a plan that hasn't
   *  started: its first point is a future close, not today. */
  markToday?: boolean;
};

/**
 * Memoised: the plan editor re-renders on every hovered point (the sidebar
 * previews that period), and the chart's props are stable across those
 * renders, so recharts is spared a full re-render per mouse move.
 */
export const ProjectionChart = memo(function ProjectionChart({
  points,
  pastCount = 0,
  color,
  heightClass = "h-80",
  onHoverIndex,
  onSelectIndex,
  selectedIndex = null,
  ghostValues,
  ghostLabel,
  portfolioValues,
  showTrading = false,
  milestones = DEFAULT_FINANCE_MILESTONES,
  todayLabel,
  markToday = true,
}: ProjectionChartProps) {
  // Only notify the parent when the hovered index actually changes — recharts
  // fires onMouseMove continuously, and re-setting parent state every frame
  // would re-render the whole sidebar per mouse move.
  const lastHoverRef = useRef<number | null>(null);
  const emitHover = (idx: number | null) => {
    if (lastHoverRef.current === idx) return;
    lastHoverRef.current = idx;
    onHoverIndex?.(idx);
  };
  // Net worth is green on a plan's own page, as on the dashboard; a plan's
  // colour (its identity among plans) is for the list and compare charts.
  const lineColor = color || NET_WORTH;
  const reducedMotion = usePrefersReducedMotion();
  // Gradient ids, unique per chart: two charts on a page must not share them.
  const gradientId = useId().replace(/:/g, "");
  const fillOf = (series: "net" | "portfolio" | "trading" | "debt" | "owed"): string =>
    `url(#${gradientId}-${series})`;

  // Build the per-point split between past (solid) and future (dashed). We use
  // a numeric x-axis (each row's `idx` is its x coordinate) so milestone
  // markers can land at the EXACT fractional crossing point between months
  // instead of snapping to the nearest data point. That avoids two milestones
  // collapsing onto the same month when both cross between the same pair of
  // points.
  const { data, crossings, yTicks, hasPortfolio, hasDebt, hasOwed, hasTrading } = useMemo(() => {
    // Every part holding money somewhere in the window is drawn across all of
    // it, its zeros on zero; one that is zero throughout isn't drawn at all.
    const parts = chartParts(points, portfolioValues, { trading: showTrading });
    const rows: ChartRow[] = points.map((p, i) => {
      const value = Number(p.netWorth.toFixed(2));
      const isPast = i < pastCount;
      const isFuture = i > pastCount;
      const isBoundary = i === pastCount;
      // Portfolio rides its own line, split past/future like net worth, with
      // the same boundary overlap so the series stays continuous.
      const portfolio = parts.portfolio?.[i] ?? null;
      // Today shares its month with that month's checkpoint, so it is named
      // by its day.
      const monthLabel =
        isBoundary && todayLabel
          ? TODAY_DAY.format(p.date)
          : MONTH_FORMATTER.format(periodDayOf(p));
      const debt = parts.debt?.[i] ?? null;
      const owedNow = parts.owed?.[i] ?? null;
      const trading = parts.trading?.[i] ?? null;
      return {
        idx: i,
        monthLabel,
        tooltipLabel:
          isBoundary && todayLabel
            ? todayLabel
            : p.skipped
              ? `${POINT_DAY.format(p.date)} · not confirmed`
              : POINT_DAY.format(p.date),
        skipped: p.skipped,
        // pastValue and futureValue overlap at the boundary to keep the line
        // visually continuous when one rendered series ends and the other
        // begins.
        pastValue: isPast || isBoundary ? value : null,
        futureValue: isFuture || isBoundary ? value : null,
        rawValue: value,
        savings: p.savings,
        tradingValue: p.tradingValue,
        totalDebt: p.totalDebt,
        investments: p.investments,
        ghostValue: ghostValues?.[i] ?? null,
        portfolioPast: portfolio != null && (isPast || isBoundary) ? portfolio : null,
        portfolioFuture:
          portfolio != null && (isFuture || isBoundary) ? portfolio : null,
        portfolioRaw: portfolio,
        debtPast: isPast || isBoundary ? debt : null,
        debtFuture: isFuture || isBoundary ? debt : null,
        receivables: p.receivables,
        owedPast: isPast || isBoundary ? owedNow : null,
        owedFuture: isFuture || isBoundary ? owedNow : null,
        tradingPast: isPast || isBoundary ? trading : null,
        tradingFuture: isFuture || isBoundary ? trading : null,
      };
    });

    // Where the trajectory crosses each milestone (first crossing), with
    // the distance from today counted in CALENDAR months between the points'
    // dates — the x position alone miscounts when the recorded past has gaps.
    const cross = milestoneCrossings(
      points.map((p, i) => ({ date: p.date, value: rows[i].rawValue })),
      pastCount,
      milestones
    ).map((c) => ({
      x: c.x,
      milestone: c.milestone,
      tooltip: `${formatMoneyTick(c.milestone)} — ${formatTimeGap(c.monthsFromToday)}`,
    }));

    // Every plotted series counts toward the axis, as it does for recharts.
    const plotted = rows.flatMap((r) => [
      r.rawValue,
      r.ghostValue,
      r.portfolioRaw,
      r.debtPast ?? r.debtFuture,
      r.owedPast ?? r.owedFuture,
      r.tradingPast ?? r.tradingFuture,
    ]);
    const ticks = niceTicks(plotted.filter((v): v is number => v !== null));

    return {
      data: rows,
      crossings: cross,
      yTicks: ticks,
      hasPortfolio: parts.portfolio !== null,
      hasDebt: parts.debt !== null,
      hasOwed: parts.owed !== null,
      hasTrading: parts.trading !== null,
    };
  }, [points, pastCount, ghostValues, portfolioValues, showTrading, milestones, todayLabel]);

  const xMax = Math.max(0, data.length - 1);

  // Measure the rendered container so the milestone-label layout can reason in
  // real pixels (labels have a fixed px width; crossings are in axis units).
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setContainerWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const isNarrow = containerWidth !== null && containerWidth < NARROW_CONTAINER;
  const labelWidthPx = isNarrow ? LABEL_WIDTH_NARROW : LABEL_WIDTH;
  const axisWidth = yAxisWidth(yTicks.map(formatMoneyTick), {
    tickMargin: Y_TICK_MARGIN,
    marginLeft: CHART_MARGIN.left,
  });

  // Every crossing keeps its line. Labels share one row while they fit; one
  // that would print over its neighbour steps up a row, and the chart makes
  // room for that row only when it is used.
  const plotWidth = Math.max(0, (containerWidth ?? 0) - CHART_MARGIN.left - axisWidth - CHART_MARGIN.right);
  const labelRows = useMemo(
    () =>
      milestoneLabelRows(
        crossings.map((c) => ({
          px: xMax > 0 ? (c.x / xMax) * plotWidth : 0,
          text: formatMoneyTick(c.milestone),
        }))
      ),
    [crossings, xMax, plotWidth]
  );
  const chartMargin = useMemo(
    () => (labelRows.includes(1) ? { ...CHART_MARGIN, top: CHART_MARGIN.top + LABEL_ROW_PX } : CHART_MARGIN),
    [labelRows]
  );
  // Today = the boundary index (pastCount): solid past meets dashed future.
  // Render the pulse there on the PAST series only; the future series skips
  // that index so we don't stack two markers on the same point.
  const renderDot = (isFutureSeries: boolean) => {
    const Dot = (props: DotRenderProps) => {
      const { cx, cy, payload, index } = props;
      const key = `dot-${isFutureSeries ? "f" : "p"}-${index ?? "x"}`;
      // A period never confirmed has no figures of its own: the line just
      // runs through it.
      if (cx == null || cy == null || payload?.skipped) return <g key={key} />;
      const isToday = markToday && payload?.idx === pastCount;
      if (isToday) {
        return isFutureSeries ? (
          <g key={key} />
        ) : (
          <TodayPulseDot key={key} cx={cx} cy={cy} color={lineColor} />
        );
      }
      // A clean line: only where it stands today and where it ends carry
      // a mark. A dot on every month turned the trend into a string of beads.
      const isEnd = isFutureSeries && payload?.idx === data.length - 1;
      return isEnd ? <circle key={key} cx={cx} cy={cy} r={4} fill={lineColor} /> : <g key={key} />;
    };
    return Dot;
  };

  const first = data[0];
  const last = data.at(-1);
  const today = data[pastCount];

  // The draw-in, on the dashboard card's clock: the portfolio sweeps in, debt
  // after it, then net worth draws as one stroke — solid past, dashed projection — each half
  // taking its slice of time and curve (see `splitEasedStroke`).
  const stroke = splitEasedStroke(data.length > 1 ? pastCount / (data.length - 1) : 1, SWEEP_MS);
  const lineBegin = STAGGER_MS * 2;
  // Once, on mount: picking a point re-renders the chart, and replaying the
  // draw-in on every click wiped the lines and drew them again.
  const [intro, setIntro] = useState(true);
  const measured = containerWidth !== null;
  useEffect(() => {
    if (!measured) return;
    const done = window.setTimeout(() => setIntro(false), lineBegin + SWEEP_MS + STAGGER_MS);
    return () => window.clearTimeout(done);
  }, [lineBegin, measured]);
  const draw = (half: "past" | "future" | "whole", begin: number) =>
    reducedMotion || !intro
      ? { isAnimationActive: false }
      : half === "whole"
        ? { isAnimationActive: true, animationBegin: begin, animationDuration: SWEEP_MS, animationEasing: asEasing(sweepEasing) }
        : {
            isAnimationActive: true,
            animationBegin: begin + (half === "future" ? stroke.second.delay : 0),
            animationDuration: half === "future" ? stroke.second.duration : stroke.first.duration,
            animationEasing: asEasing(half === "future" ? stroke.second.easing : stroke.first.easing),
          };

  return (
    // h-full so a `heightClass` of h-full reaches the card: with an auto-height
    // wrapper the chart fell back to its 16:9 aspect and left the panel's
    // bottom empty.
    <div ref={containerRef} className="h-full min-w-0">
      {/* The line in words, for anyone who can't see it. */}
      {first && last && (
        <p className="sr-only">
          Net worth {formatMoneyFull(first.rawValue)} in {first.monthLabel}
          {today && today !== first && today !== last
            ? `, ${formatMoneyFull(today.rawValue)} today (${today.monthLabel})`
            : ""}
          , projected {formatMoneyFull(last.rawValue)} by {last.monthLabel}.
        </p>
      )}
      {/* Drawn once the width is known: the measurement re-renders the chart,
          and a re-render in the middle of the draw-in ends it on the spot. */}
      {containerWidth === null ? (
        <div className={cn(heightClass, "w-full")} />
      ) : (
      <ChartContainer config={config} className={cn(heightClass, "w-full")}>
        <ComposedChart
          accessibilityLayer
          data={data}
          margin={chartMargin}
          className={onSelectIndex ? "cursor-pointer" : undefined}
          onMouseMove={(state) => {
            const raw = state?.activeTooltipIndex;
            const idx =
              typeof raw === "number" && raw >= 0 && raw < data.length
                ? raw
                : null;
            emitHover(idx);
          }}
          onMouseLeave={() => emitHover(null)}
          onClick={(state) => {
            if (!onSelectIndex) return;
            // Same index source as the hover handler — recharts resolves the
            // nearest point for us, so a click anywhere in its column counts
            // (the 4px dots would be a brutal target otherwise).
            const raw = (state as { activeTooltipIndex?: number } | undefined)
              ?.activeTooltipIndex;
            if (typeof raw === "number" && raw >= 0 && raw < data.length) {
              onSelectIndex(raw);
            }
          }}
        >
          {/* Each area fades from its colour to nothing at the baseline. The
              gradients span the whole chart (userSpaceOnUse): stretched over
              each half's own height, the past and the projection met at today
              in two different shades. */}
          <defs>
            {(
              [
                // Net worth is the chart's subject and the only wash that
                // reads; the parts are lines with a breath of colour under
                // them, or four tinted areas pile into mud.
                ["net", lineColor, 0.22, data.map((r) => r.rawValue)],
                ["portfolio", PORTFOLIO, 0.06, data.map((r) => r.portfolioRaw)],
                ["trading", TRADING, 0.06, data.map((r) => r.tradingPast ?? r.tradingFuture)],
                ["debt", DEBT, 0.06, data.map((r) => r.debtPast ?? r.debtFuture)],
                ["owed", OWED, 0.06, data.map((r) => r.owedPast ?? r.owedFuture)],
              ] as const
            ).map(([key, colour, opacity, values]) => (
              <linearGradient
                key={key}
                id={`${gradientId}-${key}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={fadeStart(values, yTicks[yTicks.length - 1], yTicks[0])}
                x2="0"
                y2="100%"
              >
                <stop offset="0%" stopColor={colour} stopOpacity={opacity} />
                <stop offset="100%" stopColor={colour} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {/* Horizontal-only grid (vertical={false}) matches the shadcn
              Line-Label example — the vertical milestone markers below carry
              the x-axis storytelling, so we don't double up. */}
          <CartesianGrid vertical={false} strokeOpacity={0.15} />
          <XAxis
            dataKey="idx"
            type="number"
            domain={[0, xMax]}
            ticks={data.map((_, i) => i)}
            tickFormatter={(v: number) => data[Math.round(v)]?.monthLabel ?? ""}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={isNarrow ? 40 : 20}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickMargin={Y_TICK_MARGIN}
            width={axisWidth}
            ticks={yTicks}
            domain={[yTicks[0], yTicks[yTicks.length - 1]]}
            tickFormatter={formatMoneyTick}
          />
          <ReferenceLine
            y={0}
            stroke="currentColor"
            strokeOpacity={0.2}
            strokeDasharray="2 2"
          />
          {selectedIndex !== null && (
            <ReferenceLine x={selectedIndex} stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.5} />
          )}
          {/* Milestone crossings — vertical dashed line at the EXACT fractional
              x where the trajectory hits the milestone. The numeric x-axis lets
              the line land between months so distinct milestones don't collide.
              Hovering a label surfaces the time-gap tooltip ("in about 5
              months"). */}
          {crossings.map((c, i) => (
            <ReferenceLine
              key={c.milestone}
              x={c.x}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeDasharray="4 4"
              label={
                labelRows[i] == null ? undefined : (
                  <MilestoneLabel
                    milestone={c.milestone}
                    tooltip={c.tooltip}
                    widthPx={labelWidthPx}
                    row={labelRows[i]}
                  />
                )
              }
            />
          ))}
          <ChartTooltip
            content={<PointTooltip lineColor={lineColor} ghostLabel={ghostLabel} />}
          />

          {/* Base plan ghost (scenario comparison) — subdued and underneath the
              plan's own lines so it reads as reference, not data. */}
          {ghostValues && (
            <Line
              dataKey="ghostValue"
              name={ghostLabel ?? "Base plan"}
              type="monotone"
              stroke="var(--muted-foreground)"
              strokeOpacity={0.5}
              strokeWidth={1.5}
              strokeDasharray="3 3"
              {...draw("whole", lineBegin)}
              connectNulls
              dot={false}
              activeDot={false}
            />
          )}

          {/* Portfolio — its own series so the user can read how much of the
              net worth is the (growing) portfolio. Solid past, dashed future,
              same convention as the net-worth line. */}
          {hasPortfolio && (
            <Area
              dataKey="portfolioPast"
              name="Portfolio"
              type="monotone"
              stroke={PORTFOLIO}
              strokeWidth={1.5}
              fill={fillOf("portfolio")}
              {...draw("past", 0)}
              connectNulls
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}
          {hasPortfolio && (
            <Area
              dataKey="portfolioFuture"
              name="Portfolio"
              type="monotone"
              stroke={PORTFOLIO}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              fill={fillOf("portfolio")}
              {...draw("future", 0)}
              connectNulls
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}

          {/* The trading account, its own series as on the dashboard: solid
              past, dashed projection at its recent pace. */}
          {hasTrading && (
            <Area
              dataKey="tradingPast"
              name="Trading"
              type="monotone"
              stroke={TRADING}
              strokeWidth={1.5}
              fill={fillOf("trading")}
              {...draw("past", 0)}
              connectNulls
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}
          {hasTrading && (
            <Area
              dataKey="tradingFuture"
              name="Trading"
              type="monotone"
              stroke={TRADING}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              fill={fillOf("trading")}
              {...draw("future", 0)}
              connectNulls
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}

          {/* Debt — red, solid past and dashed projection, so the fall to
              zero is the payoff. */}
          {hasDebt && (
            <Area
              dataKey="debtPast"
              name="Debt"
              type="monotone"
              stroke={DEBT}
              strokeWidth={1.5}
              fill={fillOf("debt")}
              {...draw("past", STAGGER_MS)}
              connectNulls={false}
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}
          {hasDebt && (
            <Area
              dataKey="debtFuture"
              name="Debt"
              type="monotone"
              stroke={DEBT}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              fill={fillOf("debt")}
              {...draw("future", STAGGER_MS)}
              connectNulls={false}
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}

          {/* Owed to you — the dashboard's purple, falling to zero as it is
              paid back; solid past, dashed projection. */}
          {hasOwed && (
            <Area
              dataKey="owedPast"
              name="Owed to you"
              type="monotone"
              stroke={OWED}
              strokeWidth={1.5}
              fill={fillOf("owed")}
              {...draw("past", STAGGER_MS)}
              connectNulls={false}
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}
          {hasOwed && (
            <Area
              dataKey="owedFuture"
              name="Owed to you"
              type="monotone"
              stroke={OWED}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              fill={fillOf("owed")}
              {...draw("future", STAGGER_MS)}
              connectNulls={false}
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}

          {/* Past — a solid line, unmarked but for today's pulsing point. Labels
              are reserved for the milestone crossings above. */}
          <Area
            dataKey="pastValue"
            name="Net worth"
            type="monotone"
            stroke={lineColor}
            strokeWidth={2}
            fill={fillOf("net")}
            {...draw("past", lineBegin)}
            connectNulls={false}
            dot={renderDot(false)}
            activeDot={{ r: 5 }}
          />

          {/* Future — dashed, same colour so the line still reads as one trend.
              Skips a dot at the boundary so the past series' pulse stands alone. */}
          <Area
            dataKey="futureValue"
            name="Net worth"
            type="monotone"
            stroke={lineColor}
            strokeWidth={2}
            strokeDasharray="6 4"
            fill={fillOf("net")}
            {...draw("future", lineBegin)}
            connectNulls={false}
            dot={renderDot(true)}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ChartContainer>
      )}
    </div>
  );
});

/**
 * Dot renderer for the comparison chart: nothing anywhere except today's row,
 * where it drops the shared `TodayPulseDot`. Plotting a dot per period would
 * bury the lines once more than one plan is on the chart.
 *
 * `boundary < 0` means no window is applied, so there is no "today" to mark.
 */
function renderTodayDot(color: string, boundary: number, dimmed: boolean) {
  const Dot = (props: {
    cx?: number;
    cy?: number;
    index?: number;
    payload?: { idx?: number };
  }) => {
    const { cx, cy, index, payload } = props;
    const key = `today-${index ?? "x"}`;
    if (cx == null || cy == null || boundary < 0 || payload?.idx !== boundary) {
      return <g key={key} />;
    }
    return (
      <g key={key} opacity={dimmed ? 0.22 : 1}>
        <TodayPulseDot cx={cx} cy={cy} color={color} />
      </g>
    );
  };
  return Dot;
}

/**
 * Tooltip for the comparison chart. Reads the hovered row directly rather than
 * the Recharts payload, because every plan contributes two series (solid past +
 * dashed future) that both carry a value on the boundary row — the default
 * content would list that plan twice there.
 */
function ComparePlansTooltip(props: {
  active?: boolean;
  payload?: Array<{ payload: Record<string, string | number | null> }>;
  seriesByPlan: Array<{ plan: ComparePlan; key: string }>;
}) {
  const { active, payload, seriesByPlan } = props;
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="grid min-w-40 gap-1.5 rounded-lg border border-border/50 bg-popover px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">{String(row.title ?? row.month ?? "")}</div>
      <div className="grid gap-1">
        {seriesByPlan.map(({ plan, key }) => {
          const value = row[`${key}Past`] ?? row[`${key}Future`];
          if (value == null) return null;
          return (
            <TooltipRow
              key={key}
              swatch={plan.color}
              label={plan.name}
              value={formatMoneyFull(Number(value))}
              valueClass={Number(value) < 0 ? "text-destructive" : undefined}
            />
          );
        })}
        {seriesByPlan.map(({ plan, key }) => {
          const value = row[`${key}DebtPast`] ?? row[`${key}DebtFuture`];
          if (value == null) return null;
          const debt = Number(value);
          return (
            <TooltipRow
              key={`${key}Debt`}
              swatch={DEBT}
              label={seriesByPlan.length > 1 ? `Debt · ${plan.name}` : "Debt"}
              value={formatMoneyFull(debt)}
              valueClass="text-destructive"
            />
          );
        })}
      </div>
    </div>
  );
}

/** What the comparison chart needs to know about a plan. */
type ComparePlan = Pick<FinancePlan, "id" | "name" | "color" | "isMain">;

/** One plan's line: its timeline (real past + calibrated future). */
export type CompareChartSeries = {
  plan: ComparePlan;
  timeline: PlanTimeline;
};

type CompareChartProps = {
  series: CompareChartSeries[];
  /** The reader's calendar day — marks the solid/dashed boundary. */
  today: Date;
  /** Tailwind height class(es) for the chart container. Defaults to `h-96`. */
  heightClass?: string;
  /** Tailwind class(es) applied to the legend wrapper — pass e.g.
   *  "hidden sm:flex" when another surface (the workspace rail) already
   *  names and colours each series, so small screens skip the redundancy. */
  legendClassName?: string;
  /** Plan to emphasize: its line thickens while every other one fades back.
   *  Null (the default) draws all lines equally. */
  focusedPlanId?: string | null;
  /** How many months to plot. Omit to draw every month any plan covers. */
  months?: number;
  /** How many of those months sit before today. Ignored without `months`. */
  pastMonths?: number;
};

export function ComparePlansChart({
  series,
  today,
  heightClass = "h-96",
  legendClassName,
  focusedPlanId = null,
  months,
  pastMonths = 3,
}: CompareChartProps) {
  const reducedMotion = usePrefersReducedMotion();
  const fillId = `${useId().replace(/:/g, "")}-emphasis`;
  // True until the first draw-in has played (see `drawIn` below).
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const done = window.setTimeout(() => setIntro(false), SWEEP_MS + STAGGER_MS * (series.length + 2));
    return () => window.clearTimeout(done);
    // Once, on mount: later prop changes redraw without animating.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const animate = intro && !reducedMotion;
  // Width drives how many month ticks fit (~72px per "May 27" label).
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setContainerWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Every derived table below is O(periods × plans) and the parents re-render
  // on each focus change and metric switch, so it is computed once per input.
  const { seriesByPlan, boundary, data, compareConfig, yAxisWidth, rowMonths, hasDebt, pastKey } = useMemo(() => {
    if (series.length === 0) {
      return {
        seriesByPlan: [],
        boundary: -1,
        data: [],
        compareConfig: {},
        yAxisWidth: 32,
        rowMonths: [] as Date[],
        hasDebt: false,
        pastKey: "",
      };
    }
    // Stable, CSS-safe series keys (series0, series1, …) rather than raw UUIDs.
    const seriesByPlan = series.map((s, i) => ({ plan: s.plan, key: `series${i}` }));

    // Rows are CALENDAR MONTHS and every plan contributes the point whose
    // period starts in that month (see `buildCompareRows`). They used to be
    // joined by array index, which drew a plan that started five months later
    // five months early, and took the window and "today" from the first plan.
    const { rows, boundary } = buildCompareRows(
      series.map((s, i) => ({ key: `series${i}`, timeline: s.timeline })),
      "netWorth",
      today,
      months,
      pastMonths
    );

    // The past is the user's one history, the same under every plan (each
    // projects from the same real position today), so one series draws it:
    // the plan being pointed at, so the past lights up with it instead of
    // fading with the main plan; otherwise the main plan, or the first.
    const pastKey = (
      seriesByPlan.find(({ plan }) => plan.id === focusedPlanId) ??
      seriesByPlan.find(({ plan }) => plan.isMain) ??
      seriesByPlan[0]
    ).key;

    // Beside net worth, each plan's debt, as on a plan's own page: what is
    // still owed, falling to zero, and drawn across the whole window when it
    // is owed anywhere in it (see `wholeSeries`). Same window, so the rows
    // line up; a month the plan doesn't cover stays empty.
    const debtRows = buildCompareRows(
      series.map((s, i) => ({ key: `series${i}`, timeline: s.timeline })),
      "totalDebt",
      today,
      months,
      pastMonths
    ).rows;
    const debtByKey = new Map(
      seriesByPlan.map(({ key }) => {
        const values = debtRows.map((r) => r.values[key] ?? null);
        return [key, wholeSeries(values) && values] as const;
      })
    );
    const debtAt = (i: number, key: string): number | null => debtByKey.get(key)?.[i] ?? null;
    const hasDebt = [...debtByKey.values()].some((v) => v !== null);

    const data = rows.map((r, i) => {
      const row: Record<string, string | number | null> = {
        month: MONTH_FORMATTER.format(r.month),
        // The tooltip's title: the month spelled out, or today itself.
        title: i === boundary ? `Today · ${TODAY_DAY.format(today)}` : LONG_MONTH.format(r.month),
        // Carried so the dot renderer can spot today's row from the payload.
        idx: i,
      };
      for (const { key } of seriesByPlan) {
        // Null where a plan has no point (before it starts, after it ends):
        // the line stops instead of dropping to $0.
        const value = r.values[key] ?? null;
        // The boundary row carries BOTH keys so solid and dashed meet.
        const past = boundary < 0 || i === boundary || (i < boundary && key === pastKey);
        row[`${key}Past`] = past ? value : null;
        row[`${key}Future`] = boundary >= 0 && i >= boundary ? value : null;
        if (hasDebt) {
          const debt = debtAt(i, key);
          row[`${key}DebtPast`] = past ? debt : null;
          row[`${key}DebtFuture`] = boundary >= 0 && i >= boundary ? debt : null;
        }
      }
      return row;
    });

    // Keyed by the real dataKeys: ChartLegendContent resolves labels through
    // `item.dataKey`, so a bare `series0` entry would leave the legend swatches
    // unlabelled now that each plan draws `series0Past` + `series0Future`.
    const compareConfig: ChartConfig = seriesByPlan.reduce((acc, { plan, key }) => {
      const entry = { label: plan.name, color: plan.color };
      acc[`${key}Past`] = entry;
      acc[`${key}Future`] = entry;
      acc[`${key}DebtPast`] = { label: "Debt", color: DEBT };
      return acc;
    }, {} as ChartConfig);

    // Sized to the widest tick actually drawn (see `yAxisWidthFor`).
    const yAxisWidth = yAxisWidthFor(
      data.flatMap((row) =>
        seriesByPlan.flatMap(({ key }) =>
          [row[`${key}Past`] ?? row[`${key}Future`], row[`${key}DebtPast`] ?? row[`${key}DebtFuture`]].map((v) =>
            v == null ? null : Number(v)
          )
        )
      )
    );

    return {
      seriesByPlan,
      boundary,
      data,
      compareConfig,
      yAxisWidth,
      rowMonths: rows.map((r) => r.month),
      hasDebt,
      pastKey,
    };
  }, [series, today, months, pastMonths, focusedPlanId]);

  const xTicks = useMemo(
    () =>
      calendarTicks(
        rowMonths,
        Math.max(2, ((containerWidth ?? 640) - yAxisWidth) / 72)
      ).map((i) => String(data[i]?.month ?? "")),
    [rowMonths, containerWidth, yAxisWidth, data]
  );

  if (series.length === 0) return null;

  // The draw-in, on the dashboard's clock, once: the shared past, then the
  // debt, then each plan's projection in turn — every line one eased stroke,
  // solid past and dashed future taking their slice of time and curve. Later
  // renders (a focus, a horizon) redraw in place, or the rail would feel slow.
  const stroke = splitEasedStroke(
    boundary > 0 && data.length > 1 ? boundary / (data.length - 1) : 1,
    SWEEP_MS
  );
  const drawIn = (half: "past" | "future", begin: number) =>
    animate
      ? {
          isAnimationActive: true,
          animationBegin: begin + (half === "future" ? stroke.second.delay : 0),
          animationDuration: half === "future" ? stroke.second.duration : stroke.first.duration,
          animationEasing: asEasing(half === "future" ? stroke.second.easing : stroke.first.easing),
        }
      : { isAnimationActive: false };
  const planBegin = (i: number): number => STAGGER_MS * (1 + i);
  // The emphasised series (the one pointed at, else the main plan) wears the
  // soft fill a plan's own page gives net worth.
  // The value range the chart spans, for where each fade starts. recharts
  // rounds its axis to nice ticks, so this is a close floor, not exact.
  const plotted = data.flatMap((r) =>
    Object.entries(r)
      .filter(([k, v]) => /^series\d+(Debt)?(Past|Future)$/.test(k) && typeof v === "number")
      .map(([, v]) => v as number)
  );
  const valueTop = plotted.length ? Math.max(0, ...plotted) : 0;
  const valueBottom = plotted.length ? Math.min(0, ...plotted) : 0;
  const emphasisedKey = seriesByPlan.find(({ plan }) =>
    focusedPlanId ? plan.id === focusedPlanId : plan.isMain
  )?.key;

  return (
    <div ref={containerRef} className="min-w-0">
    <ChartContainer config={compareConfig} className={cn(heightClass, "w-full")}>
      {/* No left margin: the YAxis already reserves its own label gutter, so a
          margin on top of it is pure dead space. */}
      <ComposedChart
        accessibilityLayer
        data={data}
        margin={{ left: 0, right: 4, top: 10, bottom: 0 }}
      >
        {/* Every plan is an area fading to the baseline, as on the other
            charts: the emphasised one fuller, the rest faint. The gradients
            span the whole chart, so a series' past and projection share one
            shade where they meet. */}
        <defs>
          {seriesByPlan.map(({ plan, key }) => {
            const top =
              key === emphasisedKey ? 0.24 : focusedPlanId && plan.id !== focusedPlanId ? 0.04 : 0.1;
            return (
              <linearGradient
                key={key}
                id={`${fillId}-${key}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={fadeStart(
                  data.map((r) => (r[`${key}Past`] ?? r[`${key}Future`]) as number | null),
                  valueTop,
                  valueBottom
                )}
                x2="0"
                y2="100%"
              >
                <stop offset="0%" stopColor={`var(--color-${key}Past)`} stopOpacity={top} />
                <stop offset="100%" stopColor={`var(--color-${key}Past)`} stopOpacity={0} />
              </linearGradient>
            );
          })}
          {(
            [
              ["debt", 0.16],
              ["debt-dim", 0.04],
            ] as const
          ).map(([id, top]) => (
            <linearGradient
              key={id}
              id={`${fillId}-${id}`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={fadeStart(
                data.flatMap((r) =>
                  seriesByPlan.map(({ key }) => (r[`${key}DebtPast`] ?? r[`${key}DebtFuture`]) as number | null)
                ),
                valueTop,
                valueBottom
              )}
              x2="0"
              y2="100%"
            >
              <stop offset="0%" stopColor={DEBT} stopOpacity={top} />
              <stop offset="100%" stopColor={DEBT} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {/* Full grid here (unlike the single-plan chart above, which stays
            horizontal-only because its milestone markers already carry the x
            axis). Kept recessive — dashed and low opacity — so it reads as
            background, never competing with the series. */}
        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
        <XAxis
          dataKey="month"
          ticks={xTicks}
          interval={0}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={4}
          width={yAxisWidth}
          tickFormatter={formatMoneyTick}
        />
        {/* Each plan is two series (solid past, dashed future) that overlap at
            today, so the stock tooltip would list every plan twice on that row.
            This one reads the row once instead. */}
        <ChartTooltip
          content={<ComparePlansTooltip seriesByPlan={seriesByPlan} />}
        />
        {/* Explicit payload in plan order. Without it the legend mirrors the
            render order, which we re-sort so the focused line paints on top —
            so the legend would reshuffle every time the pointer moved. */}
        <ChartLegend
          payload={[
            ...seriesByPlan.map(({ plan, key }) => ({
              dataKey: `${key}Past`,
              value: plan.name,
              type: "line" as const,
              color: plan.color,
            })),
            ...(hasDebt
              ? [{ dataKey: `${pastKey}DebtPast`, value: "Debt", type: "line" as const, color: DEBT }]
              : []),
          ]}
          content={<ChartLegendContent className={legendClassName} />}
        />
        {/* Debt underneath net worth: red as everywhere, thinner, dimmed with
            its plan. */}
        {hasDebt &&
          seriesByPlan.flatMap(({ plan, key }) => {
            const dimmed = focusedPlanId !== null && plan.id !== focusedPlanId;
            const shared = {
              type: "monotone" as const,
              stroke: DEBT,
              strokeWidth: 1.5,
              strokeOpacity: dimmed ? 0.22 : 0.85,
              dot: false as const,
              // The hovered month's dot, as on net worth's line.
              activeDot: { r: 4, fill: DEBT, strokeWidth: 0 },
              connectNulls: false,
              legendType: "none" as const,
            };
            // An area, as on a plan's own page: a red fade to the baseline —
            // once, on the series that draws the past. Plans usually owe the
            // same, and a fill per plan stacked from today on, so the red
            // darkened at today. The others keep their line.
            const fill = key === pastKey ? `url(#${fillId}-debt${dimmed ? "-dim" : ""})` : "none";
            return [
              <Area key={`${key}DebtPast`} dataKey={`${key}DebtPast`} {...shared} fill={fill} {...drawIn("past", 0)} />,
              <Area
                key={`${key}DebtFuture`}
                dataKey={`${key}DebtFuture`}
                strokeDasharray="6 4"
                {...shared}
                fill={fill}
                {...drawIn("future", 0)}
              />,
            ];
          })}
        {/* Recharts paints children in order, so the emphasised series (the
            one pointed at, else the main plan) goes last, on top. */}
        {[...seriesByPlan]
          .sort((a, b) => {
            const top = (p: ComparePlan): number => Number(focusedPlanId ? p.id === focusedPlanId : p.isMain);
            return top(a.plan) - top(b.plan);
          })
          .flatMap(({ plan, key }) => {
            const dimmed =
              focusedPlanId !== null && plan.id !== focusedPlanId;
            // With nothing pointed at, the main plan stands out: it is the one
            // the user lives by, and it draws the shared past.
            const emphasised = focusedPlanId ? plan.id === focusedPlanId : plan.isMain;
            const order = seriesByPlan.findIndex((s) => s.key === key);
            const shared = {
              type: "monotone" as const,
              strokeWidth: dimmed ? 1.5 : emphasised ? 2.5 : 1.5,
              strokeOpacity: dimmed ? 0.22 : 1,
              dot: false as const,
              connectNulls: false,
            };
            const past = {
              dataKey: `${key}Past`,
              stroke: `var(--color-${key}Past)`,
              ...shared,
              ...drawIn("past", STAGGER_MS),
              // "You are here" pulse where solid meets dashed — the same
              // marker the single-plan chart uses. Once, on the series that
              // draws the shared past: every plan is at the same point today,
              // and one dot per plan stacked them, the last plan's on top.
              dot: key === pastKey ? renderTodayDot(`var(--color-${key}Past)`, boundary, false) : (false as const),
            };
            // Dashed = projected. Kept out of the legend so each plan is
            // named once.
            const future = {
              dataKey: `${key}Future`,
              stroke: `var(--color-${key}Future)`,
              legendType: "none" as const,
              strokeDasharray: "6 4",
              ...shared,
              ...drawIn("future", planBegin(order)),
            };
            // Every plan an area; the emphasised one is the fuller wash and the
            // heavier line. No halo: a clean line reads better than a glowing one.
            const fill = `url(#${fillId}-${key})`;
            return [
              <Area key={`${key}Past`} {...past} fill={fill} />,
              <Area key={`${key}Future`} {...future} fill={fill} />,
            ];
          })}
      </ComposedChart>
    </ChartContainer>
    </div>
  );
}
