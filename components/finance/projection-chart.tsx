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
import { MORPH_MS } from "@/components/ui/chart-motion";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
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
import { UTC_DAY, UTC_MONTH_YEAR_LONG, UTC_SHORT_DAY, formatProjectionMonth } from "@/lib/utils/date";
import type { ChartConfig } from "@/types/chart";
import type { FinancePlan } from "@/types/finance";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import { dashboardSeries } from "./dashboard-finance-series";
import {
  CHART_START_EVENT,
  drawDelay,
  STAGGER_MS,
  sweepEasing,
  sweepReachMs,
  SWEEP_MS,
} from "./dashboard-motion";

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

const STILL = { isAnimationActive: false } as const;

/**
 * A series' arrival: the sweep, from `begin`. recharts reveals an area through
 * a clip across the whole plot, not along its own points, so a solid past and
 * a dashed projection given the same sweep draw as one stroke through today;
 * split into two consecutive animations, the stroke stalled at today while
 * the projection's clip crossed the past.
 */
function sweepFrom(begin: number): {
  isAnimationActive: true;
  animationBegin: number;
  animationDuration: number;
  animationEasing: Easing;
} {
  return { isAnimationActive: true, animationBegin: begin, animationDuration: SWEEP_MS, animationEasing: asEasing(sweepEasing) };
}

/** A change after the arrival: the shape moves to its new place in the charts' short beat. */
const MORPH = {
  isAnimationActive: true,
  animationBegin: 0,
  animationDuration: MORPH_MS,
  animationEasing: asEasing(sweepEasing),
} as const;

/** A part's own delay for the CSS chart utilities. */
function arriveAt(ms: number): React.CSSProperties {
  return { "--chart-at": `${Math.round(ms)}ms` } as React.CSSProperties;
}

/** The chart's placeholder until it can measure itself: the dashboard's curve, on the wave. */
function ChartPlaceholder({ className }: { className: string }): React.JSX.Element {
  return (
    <div data-skeleton-wave className={cn(className, "w-full")}>
      <ChartStandIn className="h-full" />
    </div>
  );
}

/**
 * Whole dollars for a projected point ("$184,302"): cents ten years out are
 * a precision the forecast does not have, and they widened the readout on a
 * phone. A recorded point keeps its cents.
 */
const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
export function formatProjectedMoney(value: number): string {
  const whole = Math.round(value);
  return WHOLE_DOLLARS.format(whole === 0 ? 0 : whole);
}
/** "+$1,204", "-$310", a bare "$0": `formatSignedCurrency` in whole dollars. */
export function formatProjectedSigned(value: number): string {
  const whole = Math.round(value);
  const sign = whole > 0 ? "+" : whole < 0 ? "-" : "";
  return `${sign}${WHOLE_DOLLARS.format(Math.abs(whole))}`;
}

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
const LONG_MONTH = UTC_MONTH_YEAR_LONG;
const TODAY_DAY = UTC_SHORT_DAY;
/** A plan point's own day: each is the balance on the anchor day ("Oct 5, 2026"). */
const POINT_DAY = UTC_DAY;

/** Axis month: "Nov ’26" (see `formatProjectionMonth`). */
const MONTH_FORMATTER = { format: formatProjectionMonth };


// Stable chart config — the line stroke is overridden per-plan inside the
// component so this only needs the label.
const config = {
  netWorth: { label: "Net worth", color: "var(--chart-1)" },
} satisfies ChartConfig;

// Axis ticks and milestone labels: "$350k", "$1.5M".
const formatMoneyTick = formatCurrencyCompact;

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
  /** During the arrival: when the stroke reaches it, so it pops in then. */
  arriveMs?: number;
  viewBox?: { x?: number; y?: number };
}): React.JSX.Element {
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
            style={props.arriveMs === undefined ? undefined : arriveAt(props.arriveMs)}
            className={cn(
              props.arriveMs !== undefined && "chart-pop",
              "block cursor-help rounded-sm text-center text-2xs font-medium leading-none text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            )}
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

// Full-precision money ("-$52,102.02"), the same form the sidebar beside the
// chart uses; a projected point's readout drops the cents
// (`formatProjectedMoney`). The axis ticks use the compact formatter.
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
  /** Rows past this index are the projection, read in whole dollars. */
  pastCount?: number;
}): React.JSX.Element | null {
  const { active, payload, lineColor, ghostLabel, pastCount = 0 } = props;
  if (!active || !payload?.length) return null;
  const row = payload.find((p) => p?.value != null)?.payload;
  if (!row) return null;
  const projected = row.idx > pastCount;
  const money = projected ? formatProjectedMoney : formatCurrency;
  const signedMoney = projected ? formatProjectedSigned : formatSignedCurrency;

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
          value={money(row.rawValue)}
          valueClass={row.rawValue < 0 ? "text-destructive" : "text-success"}
        />
        {/* Our own investments plus the managed margin (positions less what
            is owed to the investors): negative while the positions are worth
            less than the promise. */}
        {portfolioTotal != null && (
          <TooltipRow
            swatch={PORTFOLIO}
            label="Portfolio"
            value={money(portfolioTotal)}
            valueClass={portfolioTotal < 0 ? "text-destructive" : undefined}
          />
        )}
        {trading != null && (
          <TooltipRow swatch={TRADING} label="Trading" value={money(trading)} />
        )}
        {/* Never under zero (see `shownCash`). */}
        {moneySign(row.savings ?? 0) > 0 && (
          <TooltipRow swatch={CASH} label="Cash" value={money(row.savings ?? 0)} />
        )}
        {owed != null && (
          <TooltipRow swatch={OWED} label="Owed to you" value={money(owed)} />
        )}
        {debt != null && (
          <TooltipRow
            swatch={DEBT}
            label="Debt"
            value={money(debt)}
            valueClass={moneySign(debt) > 0 ? "text-destructive" : undefined}
          />
        )}
        {ghost != null && delta != null && (
          <TooltipRow
            swatch="var(--muted-foreground)"
            label={ghostLabel ?? "Base plan"}
            value={`${money(ghost)} (${signedMoney(delta)})`}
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

// The "you are here" marker for today's point: a solid dot with a ring that
// breathes out three times (`chart-pulse`). A CSS animation starts when the
// dot mounts — recharts mounts it as its line lands — where SMIL ran on the
// svg's clock and played half a ring, or none on a dot mounted late.
function TodayPulseDot({
  cx,
  cy,
  color,
}: {
  cx: number;
  cy: number;
  color: string;
}): React.JSX.Element {
  return (
    <g>
      <circle cx={cx} cy={cy} r={5} fill={color} className="chart-pulse" />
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
  // Net worth is the chart's subject and the only series with a wash under
  // it. The parts are bare lines: even a faint tint under each of four piled
  // into a grey that read as a fifth series.
  const netFill = `url(#${gradientId}-net)`;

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
  // The same element tells when the chart is on screen: below the fold it
  // holds its arrival until it is seen.
  const { ref: containerRef, waiting } = useDrawOnView<HTMLDivElement>();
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
  }, [containerRef]);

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
      // recharts mounts it as the projection's stroke lands, so it pops then.
      const isEnd = isFutureSeries && payload?.idx === data.length - 1;
      return isEnd ? <circle key={key} cx={cx} cy={cy} r={4} fill={lineColor} className="chart-pop" /> : <g key={key} />;
    };
    return Dot;
  };

  const first = data[0];
  const last = data.at(-1);
  const today = data[pastCount];

  // The draw-in, on the dashboard card's clock (`DRAW_ORDER`, which its
  // figures count up on too): trading, the portfolio, debt, what is owed to
  // you, then net worth.
  const lineBegin = drawDelay("netWorth");
  const [intro, setIntro] = useState(true);
  const drawing = containerWidth !== null && !waiting;
  const announced = useRef(false);
  useEffect(() => {
    if (!drawing) return;
    if (!announced.current) {
      announced.current = true;
      window.dispatchEvent(new Event(CHART_START_EVENT));
    }
    const done = window.setTimeout(() => setIntro(false), lineBegin + SWEEP_MS + STAGGER_MS);
    return () => window.clearTimeout(done);
  }, [lineBegin, drawing]);
  // After the arrival a change of data (a horizon, an edited line, a part or
  // the ghost coming and going) moves in the short beat. A render that moves
  // no point (picking a period) draws in place: recharts animates only
  // points that differ from the last ones.
  const draw = (begin: number) => (reducedMotion ? STILL : !intro ? MORPH : sweepFrom(begin));

  // The marks on the line arrive with the stroke that reaches them, not
  // before it; once it has drawn they are simply there.
  const reachMs = (x: number): number | undefined =>
    intro && !reducedMotion ? lineBegin + sweepReachMs(xMax > 0 ? x / xMax : 0) : undefined;
  const fadeLine = (at: number | undefined) =>
    at === undefined
      ? undefined
      : (props: React.SVGProps<SVGLineElement>): React.ReactElement<SVGElement> => (
          <line {...props} className="recharts-reference-line-line chart-fade" style={arriveAt(at)} />
        );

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
        <ChartPlaceholder className={heightClass} />
      ) : (
      <ChartContainer config={config} className={cn(heightClass, "w-full")} waiting={waiting}>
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
            <linearGradient
              id={`${gradientId}-net`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={fadeStart(data.map((r) => r.rawValue), yTicks[yTicks.length - 1], yTicks[0])}
              x2="0"
              y2="100%"
            >
              <stop offset="0%" stopColor={lineColor} stopOpacity={0.22} />
              <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          {/* Horizontal-only grid (vertical={false}) matches the shadcn
              Line-Label example — the vertical milestone markers below carry
              the x-axis storytelling, so we don't double up. */}
          <CartesianGrid vertical={false} />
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
            shape={fadeLine(reachMs(0))}
          />
          {selectedIndex !== null && (
            <ReferenceLine
              x={selectedIndex}
              stroke="currentColor"
              strokeOpacity={0.55}
              strokeWidth={1.5}
              shape={fadeLine(reachMs(selectedIndex))}
            />
          )}
          {/* Milestone crossings — vertical dashed line at the EXACT fractional
              x where the trajectory hits the milestone. The numeric x-axis lets
              the line land between months so distinct milestones don't collide.
              Hovering a label surfaces the time-gap tooltip ("in about 5
              months"). */}
          {crossings.map((c, i) => {
            const at = reachMs(c.x);
            return (
              <ReferenceLine
                key={c.milestone}
                x={c.x}
                stroke="currentColor"
                strokeOpacity={0.18}
                strokeDasharray="2 4"
                shape={fadeLine(at)}
                label={
                  labelRows[i] == null ? undefined : (
                    <MilestoneLabel
                      milestone={c.milestone}
                      tooltip={c.tooltip}
                      widthPx={labelWidthPx}
                      row={labelRows[i]}
                      arriveMs={at}
                    />
                  )
                }
              />
            );
          })}
          <ChartTooltip
            content={<PointTooltip lineColor={lineColor} ghostLabel={ghostLabel} pastCount={pastCount} />}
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
              {...draw(lineBegin)}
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
              strokeWidth={1.25}
              fill="none"
              {...draw(drawDelay("investments"))}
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
              strokeWidth={1.25}
              strokeOpacity={0.7}
              strokeDasharray="2 4"
              fill="none"
              {...draw(drawDelay("investments"))}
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
              strokeWidth={1.25}
              fill="none"
              {...draw(drawDelay("trading"))}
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
              strokeWidth={1.25}
              strokeOpacity={0.7}
              strokeDasharray="2 4"
              fill="none"
              {...draw(drawDelay("trading"))}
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
              strokeWidth={1.25}
              fill="none"
              {...draw(drawDelay("debt"))}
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
              strokeWidth={1.25}
              strokeOpacity={0.7}
              strokeDasharray="2 4"
              fill="none"
              {...draw(drawDelay("debt"))}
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
              strokeWidth={1.25}
              fill="none"
              {...draw(drawDelay("receivables"))}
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
              strokeWidth={1.25}
              strokeOpacity={0.7}
              strokeDasharray="2 4"
              fill="none"
              {...draw(drawDelay("receivables"))}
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
            fill={netFill}
            {...draw(lineBegin)}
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
            fill={netFill}
            {...draw(lineBegin)}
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
function renderTodayDot(color: string, boundary: number) {
  const Dot = (props: {
    cx?: number;
    cy?: number;
    index?: number;
    payload?: { idx?: number };
  }): React.JSX.Element => {
    const { cx, cy, index, payload } = props;
    const key = `today-${index ?? "x"}`;
    if (cx == null || cy == null || boundary < 0 || payload?.idx !== boundary) {
      return <g key={key} />;
    }
    return <TodayPulseDot key={key} cx={cx} cy={cy} color={color} />;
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
  /** Today's row: the rows after it are projected, read in whole dollars. */
  boundary: number;
}): React.JSX.Element | null {
  const { active, payload, seriesByPlan, boundary } = props;
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const money = boundary >= 0 && Number(row.idx) > boundary ? formatProjectedMoney : formatCurrency;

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
              value={money(Number(value))}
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
              value={money(debt)}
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

/**
 * A plan's series key, CSS-safe (it names a `--color-…` variable) and its
 * own: keyed by position, removing one plan handed its key to the next, whose
 * line then morphed out of the removed plan's shape.
 */
export function compareSeriesKey(planId: string): string {
  return `plan${planId.replace(/[^A-Za-z0-9]/g, "")}`;
}

/**
 * How a plan's line stands for the plan pointed at: the one pointed at (else
 * the main plan) is emphasised, and with a plan pointed at every other fades
 * back.
 */
export function compareEmphasis(
  plan: Pick<ComparePlan, "id" | "isMain">,
  focusedPlanId: string | null
): { dimmed: boolean; emphasised: boolean } {
  return {
    dimmed: focusedPlanId !== null && plan.id !== focusedPlanId,
    emphasised: focusedPlanId ? plan.id === focusedPlanId : plan.isMain,
  };
}

/**
 * Pointing at a plan restyles the lines; it does not draw them again. Their
 * opacity, width and wash cross over in a short beat instead of strobing as
 * the pointer runs down the rail.
 */
const EMPHASIS_TRANSITION =
  "[&_.recharts-area-curve]:transition-[stroke-opacity,stroke-width] [&_.recharts-area-area]:transition-[fill-opacity] [&_.recharts-area-curve]:duration-200 [&_.recharts-area-area]:duration-200 [&_.recharts-area-curve]:ease-out [&_.recharts-area-area]:ease-out motion-reduce:[&_.recharts-area-curve]:transition-none motion-reduce:[&_.recharts-area-area]:transition-none";

/** recharts' own default under an area's gradient. */
const WASH_OPACITY = 0.6;

export function ComparePlansChart({
  series,
  today,
  heightClass = "h-96",
  legendClassName,
  focusedPlanId = null,
  months,
  pastMonths = 3,
}: CompareChartProps): React.JSX.Element | null {
  const reducedMotion = usePrefersReducedMotion();
  const fillId = `${useId().replace(/:/g, "")}-wash`;
  // Width drives how many month ticks fit (~72px per "May 27" label); the
  // same element tells when the chart is on screen.
  const { ref: containerRef, waiting } = useDrawOnView<HTMLDivElement>();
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
  }, [containerRef]);

  // Drawn once the width is known and it is on screen: the measurement
  // re-renders the chart, and a re-render mid-way through the draw-in ended
  // it on the spot.
  const drawing = containerWidth !== null && !waiting;
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (!drawing || !intro) return;
    const done = window.setTimeout(() => setIntro(false), SWEEP_MS + STAGGER_MS * (series.length + 2));
    return () => window.clearTimeout(done);
  }, [drawing, intro, series.length]);
  // Pointing at a plan while the lines arrive would cut their draw-in short;
  // the emphasis applies once they have landed.
  const focus = intro && !reducedMotion ? null : focusedPlanId;

  // Every derived table below is O(periods × plans), so it is computed once
  // per input — and it does not depend on the plan pointed at, so pointing
  // moves no point and recharts draws nothing again.
  const { seriesByPlan, boundary, data, compareConfig, yTicks, axisWidth, rowMonths, hasDebt, pastKey, fades } =
    useMemo(() => {
      if (series.length === 0) {
        return {
          seriesByPlan: [],
          boundary: -1,
          data: [],
          compareConfig: {},
          yTicks: [0],
          axisWidth: 32,
          rowMonths: [] as Date[],
          hasDebt: false,
          pastKey: "",
          fades: {} as Record<string, string>,
        };
      }
      const seriesByPlan = series.map((s) => ({ plan: s.plan, key: compareSeriesKey(s.plan.id) }));

      // Rows are CALENDAR MONTHS and every plan contributes the point whose
      // period starts in that month (see `buildCompareRows`). They used to be
      // joined by array index, which drew a plan that started five months later
      // five months early, and took the window and "today" from the first plan.
      const keyed = series.map((s, i) => ({ key: seriesByPlan[i].key, timeline: s.timeline }));
      const { rows, boundary } = buildCompareRows(keyed, "netWorth", today, months, pastMonths);

      // The past is the user's one history, the same under every plan (each
      // projects from the same real position today), so one series draws it:
      // the main plan's, or the first. It stays put while plans are pointed
      // at — repainted in each hovered plan's colour, it flickered under the
      // pointer.
      const pastKey = (seriesByPlan.find(({ plan }) => plan.isMain) ?? seriesByPlan[0]).key;

      // Beside net worth, each plan's debt, as on a plan's own page: what is
      // still owed, falling to zero, and drawn across the whole window when it
      // is owed anywhere in it (see `wholeSeries`). Same window, so the rows
      // line up; a month the plan doesn't cover stays empty.
      const debtRows = buildCompareRows(keyed, "totalDebt", today, months, pastMonths).rows;
      const debtByKey = new Map(
        seriesByPlan.map(({ key }) => {
          const values = debtRows.map((r) => r.values[key] ?? null);
          return [key, wholeSeries(values) && values] as const;
        })
      );
      const debtAt = (i: number, key: string): number | null => debtByKey.get(key)?.[i] ?? null;
      const hasDebt = [...debtByKey.values()].some((v) => v !== null);

      const plotted: number[] = [];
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
          const future = boundary >= 0 && i >= boundary;
          row[`${key}Past`] = past ? value : null;
          row[`${key}Future`] = future ? value : null;
          if (value !== null && (past || future)) plotted.push(value);
          if (hasDebt) {
            const debt = debtAt(i, key);
            row[`${key}DebtPast`] = past ? debt : null;
            row[`${key}DebtFuture`] = future ? debt : null;
            if (debt !== null && (past || future)) plotted.push(debt);
          }
        }
        return row;
      });

      // Keyed by the real dataKeys: ChartLegendContent resolves labels through
      // `item.dataKey`, so a bare key entry would leave the legend swatches
      // unlabelled now that each plan draws `…Past` + `…Future`.
      const compareConfig: ChartConfig = seriesByPlan.reduce((acc, { plan, key }) => {
        const entry = { label: plan.name, color: plan.color };
        acc[`${key}Past`] = entry;
        acc[`${key}Future`] = entry;
        acc[`${key}DebtPast`] = { label: "Debt", color: DEBT };
        return acc;
      }, {} as ChartConfig);

      // The axis draws exactly these round ticks, sized to its widest label,
      // as on a plan's own chart.
      const yTicks = niceTicks(plotted);
      const axisWidth = yAxisWidth(yTicks.map(formatMoneyTick), { tickMargin: Y_TICK_MARGIN, marginLeft: 0 });
      const fades = Object.fromEntries(
        seriesByPlan.map(({ key }) => [
          key,
          fadeStart(
            data.map((r) => (r[`${key}Past`] ?? r[`${key}Future`]) as number | null),
            yTicks[yTicks.length - 1],
            yTicks[0]
          ),
        ])
      );

      return {
        seriesByPlan,
        boundary,
        data,
        compareConfig,
        yTicks,
        axisWidth,
        rowMonths: rows.map((r) => r.month),
        hasDebt,
        pastKey,
        fades,
      };
    }, [series, today, months, pastMonths]);

  const xTicks = useMemo(
    () =>
      calendarTicks(rowMonths, Math.max(2, ((containerWidth ?? 640) - axisWidth) / 72)).map((i) =>
        String(data[i]?.month ?? "")
      ),
    [rowMonths, containerWidth, axisWidth, data]
  );

  if (series.length === 0) return null;

  // The draw-in, on the dashboard's clock, once: the debt and the shared
  // past, then each plan's projection in turn. After it a new horizon or plan
  // moves the lines in the short beat, as the hero figure above them does.
  const drawIn = (begin: number) => (reducedMotion ? STILL : !intro ? MORPH : sweepFrom(begin));
  const planBegin = (i: number): number => STAGGER_MS * (1 + i);

  return (
    <div ref={containerRef} className="min-w-0">
      {containerWidth === null ? (
        <ChartPlaceholder className={heightClass} />
      ) : (
        <ChartContainer config={compareConfig} className={cn(heightClass, "w-full", EMPHASIS_TRANSITION)} waiting={waiting}>
          {/* No left margin: the YAxis already reserves its own label gutter, so a
              margin on top of it is pure dead space. */}
          <ComposedChart
            accessibilityLayer
            data={data}
            margin={{ left: 0, right: 4, top: 10, bottom: 0 }}
          >
            {/* A wash per plan, shown under the emphasised one only (a tint per
                plan stacked into a haze where the projections overlap): kept
                for all, so pointing at another plan crossfades it. The
                gradients span the whole chart, so a series' past and projection
                share one shade where they meet. */}
            <defs>
              {seriesByPlan.map(({ key }) => (
                <linearGradient
                  key={key}
                  id={`${fillId}-${key}`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1={fades[key]}
                  x2="0"
                  y2="100%"
                >
                  <stop offset="0%" stopColor={`var(--color-${key}Past)`} stopOpacity={0.2} />
                  <stop offset="100%" stopColor={`var(--color-${key}Past)`} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {/* Horizontal rules only: the dashed full grid drew a cage the lines
                had to be read through. */}
            <CartesianGrid vertical={false} />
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
              tickMargin={Y_TICK_MARGIN}
              width={axisWidth}
              ticks={yTicks}
              domain={[yTicks[0], yTicks[yTicks.length - 1]]}
              tickFormatter={formatMoneyTick}
            />
            {/* Each plan is two series (solid past, dashed future) that overlap at
                today, so the stock tooltip would list every plan twice on that row.
                This one reads the row once instead. */}
            <ChartTooltip
              content={<ComparePlansTooltip seriesByPlan={seriesByPlan} boundary={boundary} />}
            />
            {/* Explicit payload in plan order: the legend would otherwise mirror
                the render order, which puts the main plan last. */}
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
                its plan. A bare line, as on a plan's own page: debt is read off
                its slope to zero, and a red field under it fought net worth's
                wash. */}
            {hasDebt &&
              seriesByPlan.flatMap(({ plan, key }) => {
                const { dimmed } = compareEmphasis(plan, focus);
                const shared = {
                  type: "monotone" as const,
                  stroke: DEBT,
                  strokeWidth: 1.25,
                  strokeOpacity: dimmed ? 0.22 : 0.85,
                  fill: "none",
                  dot: false as const,
                  // The hovered month's dot, as on net worth's line.
                  activeDot: { r: 4, fill: DEBT, strokeWidth: 0 },
                  connectNulls: false,
                  legendType: "none" as const,
                };
                return [
                  <Area key={`${key}DebtPast`} dataKey={`${key}DebtPast`} {...shared} {...drawIn(0)} />,
                  <Area
                    key={`${key}DebtFuture`}
                    dataKey={`${key}DebtFuture`}
                    strokeDasharray="2 4"
                    {...shared}
                    {...drawIn(0)}
                  />,
                ];
              })}
            {/* Recharts paints children in order: the main plan goes last, on
                top. The order does not follow the plan pointed at — moving a
                line in the DOM cut its crossfade short — the fade of the others
                is what brings it forward. */}
            {[...seriesByPlan]
              .sort((a, b) => Number(a.plan.isMain) - Number(b.plan.isMain))
              .flatMap(({ plan, key }) => {
                const { dimmed, emphasised } = compareEmphasis(plan, focus);
                const order = seriesByPlan.findIndex((s) => s.key === key);
                const sharedPast = key === pastKey && boundary >= 0;
                const shared = {
                  type: "monotone" as const,
                  strokeWidth: emphasised ? 2.5 : 1.5,
                  strokeOpacity: dimmed ? 0.22 : 1,
                  fill: `url(#${fillId}-${key})`,
                  fillOpacity: emphasised ? WASH_OPACITY : 0,
                  dot: false as const,
                  connectNulls: false,
                };
                const past = {
                  dataKey: `${key}Past`,
                  stroke: `var(--color-${key}Past)`,
                  ...shared,
                  // The shared past is everyone's history: it never fades back
                  // with its plan.
                  ...(sharedPast ? { strokeWidth: 2.5, strokeOpacity: 1 } : null),
                  ...drawIn(STAGGER_MS),
                  // "You are here" pulse where solid meets dashed — the same
                  // marker the single-plan chart uses. Once, on the series that
                  // draws the shared past: every plan is at the same point today,
                  // and one dot per plan stacked them, the last plan's on top.
                  dot: key === pastKey ? renderTodayDot(`var(--color-${key}Past)`, boundary) : (false as const),
                };
                // Dashed = projected. Kept out of the legend so each plan is
                // named once.
                const future = {
                  dataKey: `${key}Future`,
                  stroke: `var(--color-${key}Future)`,
                  legendType: "none" as const,
                  strokeDasharray: "6 4",
                  ...shared,
                  ...drawIn(planBegin(order)),
                };
                return [<Area key={`${key}Past`} {...past} />, <Area key={`${key}Future`} {...future} />];
              })}
          </ComposedChart>
        </ChartContainer>
      )}
    </div>
  );
}
