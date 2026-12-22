"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Eyebrow } from "@/components/ui/typography";
import { addMonths, laneCount, layOutTrips, monthWeeks, type PackedRun } from "@/lib/travel/calendar";
import { cn } from "@/lib/utils";
import { formatDay, formatDayRange, formatMonthLong } from "@/lib/utils/date";
import type { Trip } from "@/types/travel";

import { newTripWithDate, tripPath } from "./trip-paths";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Where the first bar sits, clear of the day number, and how tall each lane
 * is. A week is tall enough for its deepest stack and never shorter than
 * MIN_WEEK; past that the month stretches to fill the window, so a short one
 * scrolls instead of squeezing six weeks into slivers.
 */
const LANE_TOP = 26;
const BAR_HEIGHT = 20;
const LANE_GAP = 2;
const MIN_WEEK = 64;

/**
 * Every trip on one month, each one a single bar from its first day to its
 * last — the length of the bar is the trip. A trip that wraps a week carries
 * on in the next row with square, borderless ends where it was cut, and trips
 * that share a day stack in lanes (`layOutTrips`).
 *
 * Days are YYYY-MM-DD strings throughout, compared as strings, so the memos
 * stay keyed on values that are equal from one render to the next.
 */
export function TripsCalendar({ trips, today }: { trips: Trip[]; today: string }) {
  const todayMonth = today.slice(0, 7);
  const [month, setMonth] = useState(todayMonth);
  /** The trip under the pointer, lit in every row it crosses. */
  const [lit, setLit] = useState<string | null>(null);
  /** A phone picks a day and reads it below: a 20px bar is no target for a thumb. */
  const [picked, setPicked] = useState<string | null>(today);
  const pickedTrips = useMemo(
    () =>
      picked
        ? trips.filter((t) => t.startDate <= picked && (t.endDate ?? t.startDate) >= picked)
        : [],
    [trips, picked]
  );

  const weeks = useMemo(() => {
    const sorted = [...trips].sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        (b.endDate ?? b.startDate).localeCompare(a.endDate ?? a.startDate)
    );
    // A trip that crosses three weeks is three bars and one link: the first
    // bar on screen is the one in the tab order and the accessibility tree.
    // A trip's later weeks grow with its first, so it reads as one stroke.
    const beats = new Map<string, number>();
    return monthWeeks(month).map((week, row) => {
      const bars = layOutTrips(week, sorted).map((bar) => {
        const first = !beats.has(bar.value.id);
        if (first) beats.set(bar.value.id, barBeat(row, bar.start));
        return { ...bar, first, beat: beats.get(bar.value.id) ?? 0 };
      });
      return { week, bars, lanes: laneCount(bars) };
    });
  }, [trips, month]);

  return (
    // `min-h-min` on both clipped boxes: `overflow-hidden` drops a flex
    // item's automatic minimum to zero, so on a short window the month was
    // cut off at the bottom instead of the page scrolling to it.
    <Card size="sm" className="min-h-min flex-1">
      <CardHeader>
        <CardTitle as="h2">{formatMonthLong(`${month}-01`)}</CardTitle>
        <CardAction className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={() => setMonth((m) => addMonths(m, -1))}
            aria-label="Previous month"
          >
            <ChevronLeft />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={month === todayMonth}
            onClick={() => setMonth(todayMonth)}
          >
            Today
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            aria-label="Next month"
          >
            <ChevronRight />
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col">
        <div className="flex min-h-min flex-1 flex-col gap-px overflow-hidden rounded-md border bg-border max-sm:gap-0 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent">
          <div className="grid grid-cols-7 gap-px max-sm:gap-0">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="bg-muted/40 px-1 py-1.5 text-center text-2xs font-medium text-muted-foreground max-sm:bg-transparent"
              >
                {d}
              </div>
            ))}
          </div>

          {/* Keyed by the month: a new page's bars grow again. The days themselves do not
              fade: the grid's lines are the container showing through the gaps between
              cells, and a fading cell let them flash at full strength. */}
          <div key={month} className="flex min-h-min flex-1 flex-col gap-px max-sm:gap-0">
          {weeks.map(({ week, bars, lanes }) => (
            <div
              key={week[0]}
              data-slot="calendar-week"
              className="relative grid flex-1 grid-cols-7 gap-px max-sm:gap-0 max-sm:border-t"
              // A computed layout, not a spacing choice — see the constants.
              style={{
                minHeight: Math.max(MIN_WEEK, LANE_TOP + lanes * (BAR_HEIGHT + LANE_GAP) + 4),
              }}
            >
              {week.map((day) => (
                <DayCell key={day} day={day} month={month} today={today} picked={day === picked} onPick={setPicked} />
              ))}

              {/* The bars ride over the days on a matching seven-column
                  track — same columns, same gap — which is the only way one
                  can cross a cell boundary and read as one thing. */}
              <div
                className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-x-px max-sm:gap-x-0"
                style={{ top: LANE_TOP, rowGap: LANE_GAP }}
              >
                {bars.map((bar) => (
                  <TripBar
                    key={`${bar.value.id}-${bar.start}`}
                    trip={bar.value}
                    bar={bar}
                    lit={lit === bar.value.id}
                    onLight={setLit}
                    beat={bar.beat}
                  />
                ))}
              </div>
            </div>
          ))}
          </div>
        </div>

        {picked && picked.slice(0, 7) === month && (
          <div className="flex flex-col gap-1 border-t pt-3 sm:hidden">
            <Eyebrow>{formatDay(picked)}</Eyebrow>
            {pickedTrips.map((trip) => (
              <Link
                key={trip.id}
                href={tripPath(trip.id)}
                className="-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: trip.color }} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{trip.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatDayRange(trip.startDate, trip.endDate)}
                </span>
              </Link>
            ))}
            <Link
              href={newTripWithDate(picked)}
              className="-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm text-muted-foreground outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" aria-hidden />
              New trip on this day
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DayCell({
  day,
  month,
  today,
  picked,
  onPick,
}: {
  day: string;
  month: string;
  today: string;
  picked: boolean;
  onPick: (day: string) => void;
}) {
  const inMonth = day.slice(0, 7) === month;
  const isToday = day === today;
  return (
    <div
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "group relative bg-card p-1 max-sm:bg-transparent",
        // The page's own ground, not a muted wash: in the dark theme
        // `bg-muted/20` came out LIGHTER than the card, so the days outside
        // the month were the ones that stood out.
        !inMonth && "bg-background text-muted-foreground max-sm:text-muted-foreground/50"
      )}
    >
      {/* The whole day is the "plan a trip here" target. The bars sit above
          it and keep their own links. */}
      {inMonth && (
        <Link
          href={newTripWithDate(day)}
          aria-label={`New trip on ${formatDay(day)}`}
          className="absolute inset-0 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:hidden"
        />
      )}
      {inMonth && (
        <button
          type="button"
          onClick={() => onPick(day)}
          aria-pressed={picked}
          aria-label={`Show ${formatDay(day)}`}
          className={cn(
            "absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:hidden",
            picked && "bg-primary/10"
          )}
        />
      )}
      <div className="pointer-events-none relative flex items-center justify-between max-sm:justify-center">
        <span
          className={cn(
            "inline-flex size-5 items-center justify-center rounded-full text-2xs tabular-nums",
            isToday && "bg-primary-fill font-semibold text-primary-foreground"
          )}
        >
          {Number(day.slice(-2))}
        </span>
        {inMonth && (
          <Plus
            aria-hidden
            className="hidden size-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 sm:block"
          />
        )}
      </div>
    </div>
  );
}

/** When a bar starts to grow: the month fills from its top-left day to its bottom-right one. */
export function barBeat(row: number, start: number): number {
  return row * 60 + start * 20;
}

function TripBar({
  trip,
  bar,
  lit,
  onLight,
  beat,
}: {
  trip: Trip;
  bar: Omit<PackedRun<Trip>, "value"> & { first: boolean };
  lit: boolean;
  onLight: (id: string | null) => void;
  /** Its trip's delay on the month's arrival, in ms. */
  beat: number;
}) {
  const range = formatDayRange(trip.startDate, trip.endDate);
  const light = () => onLight(trip.id);
  const dim = () => onLight(null);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={tripPath(trip.id)}
          data-slot="trip-bar"
          onMouseEnter={light}
          onMouseLeave={dim}
          onFocus={light}
          onBlur={dim}
          style={{
            gridColumn: `${bar.start + 1} / span ${bar.span}`,
            gridRow: bar.lane + 1,
            height: BAR_HEIGHT,
            // A wash of the trip's colour with a rim of it, and the label in
            // the text colour: white on the solid slot was 3.2:1 on orange
            // and 2.2:1 on yellow.
            backgroundColor: `color-mix(in oklch, ${trip.color} ${lit ? 40 : 22}%, var(--card))`,
            borderColor: `color-mix(in oklch, ${trip.color} 60%, transparent)`,
            ...({ "--chart-at": `${beat}ms` } as React.CSSProperties),
          }}
          className={cn(
            "chart-grow pointer-events-auto flex min-w-0 items-center border px-1.5 text-2xs font-medium max-sm:pointer-events-none text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
            // A rounded, inset end is where the trip begins or ends; a square
            // one running into the edge with no rim is where the week cut it.
            bar.opensRun ? "ml-1 rounded-l-sm" : "rounded-l-none border-l-0",
            bar.closesRun ? "mr-1 rounded-r-sm" : "rounded-r-none border-r-0"
          )}
          {...(bar.first
            ? { "aria-label": `${trip.title}, ${range}` }
            : { tabIndex: -1, "aria-hidden": true })}
        >
          <span className="truncate">{trip.title}</span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="top">
        <span className="block font-medium">{trip.title}</span>
        {trip.destination && <span className="block opacity-80">{trip.destination}</span>}
        <span className="block tabular-nums opacity-80">{range}</span>
      </TooltipContent>
    </Tooltip>
  );
}
