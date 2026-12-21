"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartLine, SlidersHorizontal, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useChartDraw } from "@/components/ui/chart-motion";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { maskValue, maskedCurrency } from "@/components/ui/stat-card";
import { DeltaChip } from "@/components/finance/delta-chip";
import { formatCurrency, formatCurrencyCompact, formatSignedCurrency } from "@/lib/utils/format";
import { formatMonthLong, formatProjectionMonth } from "@/lib/utils/date";
import { yearMarkedTicks } from "@/lib/utils/year-ticks";
import { buildMarginHistory, type MarginPoint } from "@/lib/finance/margin-history";
import { cn } from "@/lib/utils";
import { foldForSearch } from "@/lib/utils/text";
import type { MarginHistoryInput } from "@/types/margin";

/** Range options, months back from today; "all" keeps the whole history. */
const RANGES = [
  ["3", "3M"],
  ["6", "6M"],
  ["12", "1Y"],
  ["60", "5Y"],
  ["all", "All"],
] as const;
type RangeValue = (typeof RANGES)[number][0];

const CONFIG = {
  deployed: { label: "Allocations", color: "var(--chart-1)" },
  liability: { label: "Owed to investors", color: "var(--chart-2)" },
} as const;

/** "Oct" for a `YYYY-MM` month. */
function shortMonth(month: string): string {
  const [y, mo] = month.split("-");
  return new Date(Number(y), Number(mo) - 1).toLocaleDateString("en-US", { month: "short" });
}

const CURSOR = { stroke: "var(--foreground)", strokeWidth: 1, strokeOpacity: 0.3 };
const ACTIVE_DOT = { r: 4, strokeWidth: 2, fill: "var(--background)" };

export type MarginBandPoint = MarginPoint & {
  /** The gap between the two lines, lower edge first, whichever is on top. */
  gap: [number, number];
};

/** The gap between the lines at every month: one band, coloured by `marginStops`. */
export function withMarginBands(points: MarginPoint[]): MarginBandPoint[] {
  return points.map((p) => ({
    ...p,
    gap: [Math.min(p.deployed, p.liability), Math.max(p.deployed, p.liability)],
  }));
}

export type MarginStop = { offset: number; ahead: boolean };

/**
 * Where the band turns from green (the money clears the promise) to red (it
 * falls short), as hard gradient stops across the plot's width. A crossing
 * between two months is placed where the straight line between them crosses,
 * so the colour changes where the lines meet and not at a month: two bands
 * that each switch at a month paint both sides of the crossing wrongly.
 * Months are evenly spaced on the axis, so month i sits at i / (n - 1).
 */
export function marginStops(points: MarginPoint[]): MarginStop[] {
  if (points.length === 0) return [];
  const last = points.length - 1;
  const at = (x: number): number => (last === 0 ? 0 : x / last);
  let ahead = points[0].margin >= 0;
  const stops: MarginStop[] = [{ offset: 0, ahead }];
  for (let i = 0; i < last; i++) {
    const a = points[i].margin;
    const b = points[i + 1].margin;
    if (a >= 0 === b >= 0) continue;
    const t = a / (a - b);
    stops.push({ offset: at(i + t), ahead }, { offset: at(i + t), ahead: !ahead });
    ahead = !ahead;
  }
  stops.push({ offset: 1, ahead });
  return stops;
}

/**
 * The one chart an owner gets: what the deployed capital is really worth
 * against what is owed, month by month.
 *
 * Both series on one axis on purpose — the gap between them IS the margin, and
 * the whole point is to see it directly rather than infer it from two charts.
 * When Allocations sits below Owed, the promise is being paid out of pocket.
 *
 * Its header is where the book's two live figures are read: what the money is
 * worth today, large, and the margin under it, each against last month's.
 *
 * Filtering re-derives the series in the browser from the raw contributions,
 * which is why no round trip happens when the filter changes.
 */
export function MarginChart({
  input,
  hideValues = false,
  status,
}: {
  input: MarginHistoryInput;
  hideValues?: boolean;
  /** Rendered in the chart's bottom-right corner — the price freshness. */
  status?: ReactNode;
}) {
  // Empty means everybody / every method.
  const [investorIds, setInvestorIds] = useState<string[]>([]);
  const [methodIds, setMethodIds] = useState<string[]>([]);
  // Months back from today, or null for everything. Trimming the range is a
  // different question from filtering who is in it, so it gets its own control
  // rather than hiding inside the popover.
  const [range, setRange] = useState<RangeValue>("all");
  const months = range === "all" ? null : Number(range);
  const { ref, waiting } = useDrawOnView();
  const draw = useChartDraw(3, !waiting);

  const data = useMemo(() => {
    const keep = <T extends { investorId: string; methodId: string }>(rows: T[]) =>
      rows.filter(
        (r) =>
          (investorIds.length === 0 || investorIds.includes(r.investorId)) &&
          (methodIds.length === 0 || methodIds.includes(r.methodId))
      );

    const series = buildMarginHistory({
      contributions: keep(input.contributions),
      liabilities: keep(input.liabilities),
      cashFlows: keep(input.cashFlows),
      prices: new Map(input.prices),
      today: input.today,
    });

    // Trim AFTER building: the series has to be derived from every
    // contribution, or a window that starts mid-history would forget the units
    // bought before it and draw a position that never existed.
    return withMarginBands(months === null ? series : series.slice(-months));
  }, [input, investorIds, methodIds, months]);
  const stops = useMemo(() => marginStops(data), [data]);
  const bandId = `margin-band-${useId().replace(/:/g, "")}`;
  const monthTick = yearMarkedTicks(
    shortMonth,
    (m) => formatProjectionMonth(new Date(`${m}-01T00:00:00Z`)),
    data.map((p) => p.month)
  );

  const filterCount = investorIds.length + methodIds.length;
  const filtered = filterCount > 0;
  const clearFilters = (): void => {
    setInvestorIds([]);
    setMethodIds([]);
  };

  const noHistory = filtered ? (
    <EmptyState
      icon={ChartLine}
      title="Nothing to plot for this filter"
      action={
        <Button variant="outline" size="sm" onClick={clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={ChartLine}
      title="Not enough history yet"
      description="The chart needs at least two months of contributions."
    />
  );
  if (data.length === 0) return noHistory;

  // One month is no line to draw, but it is a book with figures to read.
  const latest = data[data.length - 1];
  const previous = data.length >= 2 ? data[data.length - 2] : null;
  const since = previous
    ? { month: shortMonth(previous.month), label: formatMonthLong(`${previous.month}-01`) }
    : null;
  const money = (v: number): string => maskedCurrency(v, hideValues);
  const signedMoney = (v: number): string =>
    hideValues ? `${v < 0 ? "-" : "+"}${maskValue(formatCurrency(v))}` : formatSignedCurrency(v);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Eyebrow as="div">
            Allocations {filtered && <span className="normal-case tracking-normal">(filtered)</span>}
          </Eyebrow>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Mono className="text-3xl font-semibold tabular-nums sm:text-4xl">{money(latest.deployed)}</Mono>
            {previous && since && (
              <DeltaChip delta={latest.deployed - previous.deployed} since={since} hideValues={hideValues} />
            )}
          </div>
          <Text variant="small" as="p">
            Margin{" "}
            <Mono
              className={cn(
                "font-semibold tabular-nums",
                latest.margin >= 0 ? "text-success" : "text-destructive"
              )}
            >
              {money(latest.margin)}
            </Mono>
            {previous && since && ` · ${signedMoney(latest.margin - previous.margin)} vs ${since.month}`}
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            size="sm"
            aria-label="Date range"
            value={range}
            onValueChange={(v) => v && setRange(v as RangeValue)}
          >
            {RANGES.map(([value, label]) => (
              <ToggleGroupItem key={value} value={value} className="font-mono tabular-nums max-sm:px-3">
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm">
                <SlidersHorizontal />
                Filters
                {filtered && (
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    {filterCount}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 flex-col gap-4">
            <MultiSelectFilter
              label="Investors"
              noun="investor"
              options={input.investors.map((i) => ({
                id: i.id,
                label: i.isOwn ? `${i.name} (you)` : i.name,
              }))}
              value={investorIds}
              onChange={setInvestorIds}
            />
            <MultiSelectFilter
              label="Methods"
              noun="method"
              options={input.methods.map((m) => ({ id: m.id, label: m.name }))}
              value={methodIds}
              onChange={setMethodIds}
            />
            {filtered && (
              <Button variant="ghost" size="sm" className="w-full" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {data.length < 2 ? (
        noHistory
      ) : (
      <ChartContainer ref={ref} waiting={waiting} config={CONFIG} className="h-72 w-full sm:h-80">
        <AreaChart accessibilityLayer data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={24}
            tickFormatter={monthTick}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={hideValues ? 8 : 56}
            tickFormatter={(v: number) => (hideValues ? "" : formatCurrencyCompact(v))}
          />
          <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.4} />
          <ChartTooltip
            cursor={CURSOR}
            content={
              <ChartTooltipContent
                formatter={(value, name, item) => (
                  <>
                    <span className="flex w-full justify-between gap-4">
                      <span className="text-muted-foreground">
                        {CONFIG[name as keyof typeof CONFIG]?.label ?? name}
                      </span>
                      <Mono className="tabular-nums">{money(value as number)}</Mono>
                    </span>
                    {/* The gap between the two lines is the whole point of the
                        chart — say it rather than make the reader subtract. */}
                    {name === "deployed" && (
                      <span className="flex w-full justify-between gap-4 border-t pt-1">
                        <span className="font-medium">Margin</span>
                        <Mono
                          className={cn(
                            "font-medium tabular-nums",
                            (item.payload as MarginPoint).margin >= 0
                              ? "text-success"
                              : "text-destructive"
                          )}
                        >
                          {money((item.payload as MarginPoint).margin)}
                        </Mono>
                      </span>
                    )}
                  </>
                )}
                labelFormatter={(m: string) => formatMonthLong(`${m}-01`)}
              />
            }
          />
          {/* The gap itself, the only fill: green where the money clears the promise, red
              where it falls short, turning where the lines cross. */}
          <defs>
            <linearGradient id={bandId} x1="0" x2="1" y1="0" y2="0">
              {stops.map((stop, i) => (
                <stop key={i} offset={stop.offset} stopColor={stop.ahead ? "var(--success)" : "var(--destructive)"} />
              ))}
            </linearGradient>
          </defs>
          <Area
            dataKey="gap"
            type="monotone"
            stroke="none"
            fill={`url(#${bandId})`}
            fillOpacity={0.12}
            tooltipType="none"
            activeDot={false}
            {...draw(2)}
          />
          <Area
            dataKey="liability"
            type="monotone"
            stroke="var(--color-liability)"
            fill="none"
            strokeWidth={2}
            activeDot={ACTIVE_DOT}
            {...draw(0)}
          />
          <Area
            dataKey="deployed"
            type="monotone"
            stroke="var(--color-deployed)"
            fill="none"
            strokeWidth={2}
            activeDot={ACTIVE_DOT}
            {...draw(1)}
          />
        </AreaChart>
      </ChartContainer>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          {data.length >= 2 && (
            <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Legend">
              {(Object.keys(CONFIG) as (keyof typeof CONFIG)[]).map((key) => (
                <li key={key} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-block h-0.5 w-3 rounded-full"
                    style={{ background: CONFIG[key].color }}
                  />
                  <Text variant="small" as="span">
                    {CONFIG[key].label}
                  </Text>
                </li>
              ))}
            </ul>
          )}
          <Text variant="small">
            Where Allocations sits below Owed, the promised return is being covered out
            of pocket.
          </Text>
        </div>
        {status}
      </div>
    </section>
  );
}

/**
 * Pick any number of options by typing; each pick becomes a chip with its own
 * remove button. Nothing picked means no filter.
 */
function MultiSelectFilter({
  label,
  noun,
  options,
  value,
  onChange,
}: {
  label: string;
  /** Singular, for the input and the empty message ("investor"). */
  noun: string;
  options: { id: string; label: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const selected = options.filter((o) => value.includes(o.id));
  const remaining = options.filter((o) => !value.includes(o.id));

  return (
    <div className="flex flex-col gap-2">
      <Eyebrow as="div" size="sm">
        {label}
      </Eyebrow>

      {selected.length === 0 ? (
        <Text variant="small">All {label.toLowerCase()}</Text>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Selected ${label.toLowerCase()}`}>
          {selected.map((o) => (
            <li key={o.id} className="max-w-full">
              <Badge variant="secondary" className="h-6 max-w-full gap-0.5 pr-0">
                <span className="truncate">{o.label}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="size-6 rounded-full"
                  aria-label={`Remove ${o.label}`}
                  onClick={() => onChange(value.filter((id) => id !== o.id))}
                >
                  <X />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      )}

      {remaining.length > 0 && (
        <Command
          // cmdk names its input after this label (aria-labelledby), which
          // wins over an aria-label on the input itself.
          label={`Add ${noun}`}
          className="rounded-lg! border p-0"
          // By label, ignoring case and accents; cmdk's default scores the
          // item's value, which is an id here.
          filter={(_value, search, keywords) =>
            foldForSearch(keywords?.join(" ") ?? "").includes(foldForSearch(search)) ? 1 : 0
          }
        >
          <CommandInput placeholder={`Add ${noun}…`} value={search} onValueChange={setSearch} />
          <CommandList className="max-h-40">
            <CommandEmpty className="py-3 text-xs">No {noun} matches</CommandEmpty>
            <CommandGroup>
              {remaining.map((o) => (
                <CommandItem
                  key={o.id}
                  value={o.id}
                  keywords={[o.label]}
                  onSelect={() => {
                    onChange([...value, o.id]);
                    // Ready for the next name.
                    setSearch("");
                  }}
                >
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      )}
    </div>
  );
}
