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
  chartParts,
  milestoneCrossings,
  periodDayOf,
} from "@/lib/finance/chart-series";
import { DEFAULT_FINANCE_MILESTONES } from "@/lib/finance/milestones";

import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { niceTicks, yAxisWidth } from "@/lib/utils/chart-axis";
import {
  formatCurrency,
  formatSignedCurrency,
  formatSignedWholeCurrency,
  formatWholeCurrency,
  moneySign,
} from "@/lib/utils/format";
import type { ChartConfig } from "@/types/chart";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import { dashboardSeries } from "./dashboard-finance-series";
import {
  CHART_START_EVENT,
  drawDelay,
  STAGGER_MS,
  sweepReachMs,
  SWEEP_MS,
} from "./dashboard-motion";
import {
  ChartPlaceholder,
  DEBT,
  MONTH_FORMATTER,
  MORPH,
  POINT_DAY,
  STILL,
  TODAY_DAY,
  TodayPulseDot,
  TooltipRow,
  Y_TICK_MARGIN,
  arriveAt,
  fadeStart,
  formatMoneyTick,
  sweepFrom,
} from "./projection-chart-parts";

/**
 * The parts wear the dashboard card's colours here too, so a colour means the
 * same thing on every finance chart: net worth green, the portfolio cyan,
 * debt red.
 */
const NET_WORTH = dashboardSeries("netWorth").color;
const PORTFOLIO = dashboardSeries("investments").color;
const OWED = dashboardSeries("receivables").color;
const CASH = dashboardSeries("savings").color;
const TRADING = dashboardSeries("trading").color;

// Stable chart config — the line stroke is overridden per-plan inside the
// component so this only needs the label.
const config = {
  netWorth: { label: "Net worth", color: "var(--chart-1)" },
} satisfies ChartConfig;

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
// (`formatWholeCurrency`). The axis ticks use the compact formatter.
const formatMoneyFull = formatCurrency;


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
  const money = projected ? formatWholeCurrency : formatCurrency;
  const signedMoney = projected ? formatSignedWholeCurrency : formatSignedCurrency;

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
