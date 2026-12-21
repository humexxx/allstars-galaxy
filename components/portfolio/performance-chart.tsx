"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { useId, useMemo, useState } from "react";

import { useChartDraw } from "@/components/ui/chart-motion";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { formatDay, formatShortDay } from "@/lib/utils/date";
import {
  formatCurrency,
  formatCurrencyCompact,
  formatPercent,
  formatSignedCurrency,
  formatSignedPercent,
} from "@/lib/utils/format";
import type { ChartConfig, ChartDataPoint } from "@/types/chart";
import { pointsOfLastDays, rangeGain, RECENT_DAYS, type CashFlowPoint } from "./performance-series";

const chartConfig = {
  value: {
    label: "Portfolio value",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

const RANGES = ["1M", "3M", "YTD", "1Y", "All"] as const;
type Range = (typeof RANGES)[number];

type PerformanceChartProps = {
  data: ChartDataPoint[];
  /** Approved cash in (+) and out (-). Without them every deposit inside the
   *  range counted as performance: a $3,000 top-up read as a 40% gain. */
  cashFlows?: CashFlowPoint[];
};

export function PerformanceChart({
  data,
  cashFlows = [],
  hideValues = false,
}: PerformanceChartProps & { hideValues?: boolean }) {
  const timeZone = useReaderTimeZone();
  const gradientId = `performance-${useId().replace(/:/g, "")}`;
  const [timeRange, setTimeRange] = useState<Range>("All");
  const { ref, waiting } = useDrawOnView();
  const draw = useChartDraw(1, !waiting);

  const filteredData = useMemo(() => {
    if (timeRange === "All" || data.length === 0) return data;

    const now = new Date();
    // YTD is a calendar boundary, not a rolling window — Jan 1 of this year.
    if (timeRange === "YTD") {
      const startDate = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
      return data.filter((point) => new Date(point.date) >= startDate);
    }
    return pointsOfLastDays(data, { "1M": RECENT_DAYS, "3M": 90, "1Y": 365 }[timeRange], now);
  }, [data, timeRange]);

  const first = filteredData[0]?.value ?? 0;
  const { gain: delta, percent: deltaPct } = useMemo(
    () => rangeGain(filteredData, cashFlows),
    [filteredData, cashFlows]
  );
  const positive = delta >= 0;

  return (
    <section className="flex flex-col gap-3">
      {/* Inline legend strip — no card chrome, sits on page bg. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Heading level="h5" as="h2" className="text-muted-foreground">
            Balance over time
          </Heading>
          {filteredData.length > 1 && (
            <Text variant="small">
              <Mono className={cn(positive ? "text-success" : "text-destructive")}>
                {hideValues
                  ? formatSignedPercent(deltaPct, 2)
                  : `${formatSignedCurrency(delta)} (${formatPercent(Math.abs(deltaPct), 2)})`}
              </Mono>{" "}
              since {formatDay(filteredData[0].date, timeZone)}
            </Text>
          )}
        </div>
        <ToggleGroup
          type="single"
          size="sm"
          aria-label="Time range"
          value={timeRange}
          onValueChange={(v) => v && setTimeRange(v as Range)}
        >
          {RANGES.map((r) => (
            <ToggleGroupItem key={r} value={r} className="font-mono tabular-nums max-sm:px-3">
              {r}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* Chart body — no card, no border. The page background carries it. */}
      {filteredData.length < 2 ? (
        <div className="flex h-72 w-full items-center justify-center sm:h-80">
          <Text variant="small">No movement in this range</Text>
        </div>
      ) : (
        <ChartContainer ref={ref} waiting={waiting} config={chartConfig} className="h-72 w-full sm:h-80">
          <AreaChart
            accessibilityLayer
            data={filteredData}
            margin={{ left: 0, right: 0, top: 8, bottom: 0 }}
          >
            {/* A wash that fades to nothing at the baseline: a flat fill under
                a tall area was a slab of colour, and the line got lost on it. */}
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={48}
              tickFormatter={(value: string) => formatShortDay(value, timeZone)}
            />
            <YAxis
              orientation="right"
              tickLine={false}
              axisLine={false}
              tickMargin={4}
              width={56}
              tickFormatter={(value: number) =>
                hideValues
                  ? first === 0
                    ? ""
                    : formatPercent(((value - first) / first) * 100, 0)
                  : formatCurrencyCompact(value)
              }
              domain={["auto", "auto"]}
            />
            <ChartTooltip
              cursor={{ stroke: "var(--foreground)", strokeWidth: 1, strokeOpacity: 0.3 }}
              content={
                <ChartTooltipContent
                  indicator="line"
                  // Hovering must not leak the amount the axis is hiding.
                  formatter={(value) =>
                    hideValues
                      ? first === 0
                        ? "—"
                        : `${formatSignedPercent((((value as number) - first) / first) * 100, 1)} vs start`
                      : formatCurrency(value as number)
                  }
                  labelFormatter={(value: string) => formatDay(value, timeZone)}
                />
              }
            />
            <Area
              dataKey="value"
              type="monotone"
              fill={`url(#${gradientId})`}
              stroke="var(--color-value)"
              strokeWidth={2}
              activeDot={{ r: 4, strokeWidth: 2, fill: "var(--background)" }}
              {...draw()}
            />
          </AreaChart>
        </ChartContainer>
      )}

      {filteredData.length > 1 && (
        <Text variant="small">The gain leaves out money added or withdrawn.</Text>
      )}
    </section>
  );
}
