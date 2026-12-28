"use client";

import { useEffect, useState } from "react";

import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { cn } from "@/lib/utils";
import { UTC_DAY, UTC_MONTH_YEAR_LONG, UTC_SHORT_DAY, formatProjectionMonth } from "@/lib/utils/date";
import { formatCurrencyCompact } from "@/lib/utils/format";

import { dashboardSeries } from "./dashboard-finance-series";
import { MORPH_MS, SWEEP_MS, sweepEasing } from "@/components/ui/motion-clock";

export const DEBT = dashboardSeries("debt").color;

// recharts types `animationEasing` as the named curves only, but its
// animator (react-smooth) takes any t → progress function.
export type Easing = "ease-out";
// Floored at 0: the split curves land a hair below it at the start
// (-1.3e-9), and the area's reveal clip took that as a width, which an SVG
// <rect> refuses with a console error on every load.
export const asEasing = (fn: (t: number) => number): Easing => ((t: number): number => Math.max(0, fn(t))) as unknown as Easing;

export const STILL = { isAnimationActive: false } as const;

/**
 * A series' arrival: the sweep, from `begin`. recharts reveals an area through
 * a clip across the whole plot, not along its own points, so a solid past and
 * a dashed projection given the same sweep draw as one stroke through today;
 * split into two consecutive animations, the stroke stalled at today while
 * the projection's clip crossed the past.
 */
export function sweepFrom(begin: number): {
  isAnimationActive: true;
  animationBegin: number;
  animationDuration: number;
  animationEasing: Easing;
} {
  return { isAnimationActive: true, animationBegin: begin, animationDuration: SWEEP_MS, animationEasing: asEasing(sweepEasing) };
}

/** A change after the arrival: the shape moves to its new place in the charts' short beat. */
export const MORPH = {
  isAnimationActive: true,
  animationBegin: 0,
  animationDuration: MORPH_MS,
  animationEasing: asEasing(sweepEasing),
} as const;

/** A part's own delay for the CSS chart utilities. */
export function arriveAt(ms: number): React.CSSProperties {
  return { "--chart-at": `${Math.round(ms)}ms` } as React.CSSProperties;
}

/**
 * A chart's container: its width (null until measured) and whether it is still
 * below the fold. Draw only once the width is known and it is on screen: the
 * measurement re-renders the chart, and a re-render mid-way through the
 * draw-in ended it on the spot.
 */
export function useMeasuredChart(): {
  ref: React.RefObject<HTMLDivElement | null>;
  waiting: boolean;
  width: number | null;
} {
  const { ref, waiting } = useDrawOnView<HTMLDivElement>();
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return { ref, waiting, width };
}

/** The chart's placeholder until it can measure itself: the dashboard's curve, on the wave. */
export function ChartPlaceholder({ className }: { className: string }): React.JSX.Element {
  return (
    <div data-skeleton-wave className={cn(className, "w-full")}>
      <ChartStandIn className="h-full" />
    </div>
  );
}

/**
 * Where a series' fade starts, as a share of the chart's height: at the
 * series' own peak. The fades span the whole chart (so a series' past and
 * projection share one shade across today); started at the chart's top
 * instead, a series far below it — debt under a growing net worth — got only
 * the faint end of its fade.
 */
export function fadeStart(values: readonly (number | null | undefined)[], top: number, bottom: number): string {
  const finite = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (finite.length === 0 || top <= bottom) return "0%";
  const peak = Math.max(...finite);
  return `${Math.min(100, Math.max(0, ((top - peak) / (top - bottom)) * 100))}%`;
}

// Format projection dates in UTC — the projection generates months at UTC
// midnight, so any local timezone with a negative offset would shift the
// formatted month back a day and show e.g. "Apr" for a "May 2026" bucket.
export const LONG_MONTH = UTC_MONTH_YEAR_LONG;
export const TODAY_DAY = UTC_SHORT_DAY;
/** A plan point's own day: each is the balance on the anchor day ("Oct 5, 2026"). */
export const POINT_DAY = UTC_DAY;

/** Axis month: "Nov ’26" (see `formatProjectionMonth`). */
export const MONTH_FORMATTER = { format: formatProjectionMonth };

// Axis ticks and milestone labels: "$350k", "$1.5M".
export const formatMoneyTick = formatCurrencyCompact;

// The tick labels end `Y_TICK_MARGIN` short of the plot.
export const Y_TICK_MARGIN = 8;

// One labelled line inside the custom tooltip: colour swatch + label on the
// left, right-aligned mono value.
export function TooltipRow({
  swatch,
  label,
  value,
  valueClass,
}: {
  swatch: string;
  label: string;
  value: string;
  valueClass?: string;
}): React.JSX.Element {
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
      <span className={cn("tabular-nums text-foreground", valueClass)}>
        {value}
      </span>
    </div>
  );
}

// The "you are here" marker for today's point: a solid dot with a ring that
// breathes out three times (`chart-pulse`). A CSS animation starts when the
// dot mounts — recharts mounts it as its line lands — where SMIL ran on the
// svg's clock and played half a ring, or none on a dot mounted late.
export function TodayPulseDot({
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
