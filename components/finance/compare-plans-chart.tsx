"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";

import { buildCompareRows, calendarTicks, wholeSeries, type PlanTimeline } from "@/lib/finance/chart-series";

import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip } from "@/components/ui/chart";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { cn } from "@/lib/utils";
import { niceTicks, yAxisWidth } from "@/lib/utils/chart-axis";
import { formatCurrency, formatWholeCurrency } from "@/lib/utils/format";
import type { ChartConfig } from "@/types/chart";
import type { FinancePlan } from "@/types/finance";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import { STAGGER_MS, SWEEP_MS } from "./dashboard-motion";
import {
  ChartPlaceholder,
  DEBT,
  LONG_MONTH,
  MONTH_FORMATTER,
  MORPH,
  STILL,
  TODAY_DAY,
  TodayPulseDot,
  TooltipRow,
  Y_TICK_MARGIN,
  fadeStart,
  formatMoneyTick,
  sweepFrom,
} from "./projection-chart-parts";

/**
 * Dot renderer for the comparison chart: nothing anywhere except today's row,
 * where it drops the shared `TodayPulseDot`. Plotting a dot per period would
 * bury the lines once more than one plan is on the chart.
 *
 * `boundary < 0` means no window is applied, so there is no "today" to mark.
 */
function renderTodayDot(
  color: string,
  boundary: number
): (props: { cx?: number; cy?: number; index?: number; payload?: { idx?: number } }) => React.JSX.Element {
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
  const money = boundary >= 0 && Number(row.idx) > boundary ? formatWholeCurrency : formatCurrency;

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
