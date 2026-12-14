"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { moneyRange } from "@/lib/travel/format";
import { formatMonthLong, formatWeekdayDay } from "@/lib/utils/date";
import { MarqueeText } from "./marquee-text";

import type {
  CalendarTrip,
  SharedCalendarTrip,
  TripItem,
  TripItemWithStops,
} from "@/types/travel";
import { moveTripItemAction } from "@/app/actions/travel";
/**
 * Loaded when an item is opened, never before.
 *
 * The shared page mounts `SharedTripCalendar`, which never renders it, and a
 * visitor who cannot edit anything has no reason to download the form that
 * edits it.
 */
const ItemForm = dynamic(() =>
  import("./item-form").then((m) => ({ default: m.ItemForm }))
);
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { categoryMeta } from "./category";

import { readerCost, viewerItems, type ItineraryViewer } from "@/lib/travel/viewer";
import {
  addMonths,
  isoDay,
  daysBetween,
  laneCount,
  layOutWeek,
  monthWeeks,
  shiftDay,
  type CalendarItem,
} from "@/lib/travel/calendar";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Native drag and drop, the way `components/finance/plan-calendar.tsx`
 * already does it in this repo: a private MIME type so a stray drag from
 * anywhere else is ignored, and the day the drag began so the item keeps its
 * grip — pick a cruise up on its fourth night and it lands on its fourth
 * night, not its first.
 */
const DND_MIME = "application/x-allstars-trip-item";
type DragPayload = { id: string; grabbedOn: string };

function dayLabel(day: string | null | undefined): string {
  return day ? formatWeekdayDay(day) : "—";
}

/**
 * Where the first bar sits, clear of the date, and how tall each lane is.
 *
 * A cell is then tall enough for its week's deepest stack plus a line for the
 * day's cost — without that last allowance the bars were drawn straight over
 * the figures. MIN_CELL keeps a quiet week from collapsing into a strip; a
 * month of thin bands does not read as a calendar.
 */
const LANE_TOP = 22;
const LANE_HEIGHT = 22;
/** Breathing room between two runs stacked on the same day. */
const LANE_GAP = 4;
const MIN_CELL = 64;

/** Static so Tailwind can see them; arbitrary values would not be generated. */
const COL_START = [
  "col-start-1", "col-start-2", "col-start-3", "col-start-4",
  "col-start-5", "col-start-6", "col-start-7",
];
const COL_SPAN = [
  "col-span-1", "col-span-2", "col-span-3", "col-span-4",
  "col-span-5", "col-span-6", "col-span-7",
];

/** What the month draws an item from, whoever is looking at it. */
type MonthItem = Pick<TripItem, "id" | "title" | "category" | "scheduledOn" | "endsOn">;

/** The planner's handles on an item. A shared link has none. */
type MonthEdit = {
  open: (itemId: string) => void;
  move: (itemId: string, dates: { scheduledOn: string; endsOn: string | null }) => void;
  busy: boolean;
};

/**
 * The trip laid out on the calendar it will actually happen on.
 *
 * The list view answers "what is the plan"; this one answers "what does the
 * month look like" — where the free days are, how long the cruise really runs,
 * whether two things collide.
 *
 * Runs are drawn as bars across the days they occupy rather than as a repeated
 * chip in each cell, because the length of the bar IS the information. A
 * return flight is deliberately two bars and not one: its second date is the
 * day it comes back, not a day it occupies.
 *
 * Drawn from `MonthItem` and nothing wider, so the share link's version can be
 * handed only what it shows. The planner's `TripCalendar` and the link's
 * `SharedTripCalendar` decide the figures and whether a bar is a handle.
 */
function MonthCalendar({
  startDate,
  endDate,
  items: source,
  prices,
  badge,
  edit,
  children,
}: {
  startDate: string;
  endDate: string | null;
  /** Already narrowed to whoever the month is for. */
  items: MonthItem[];
  /**
   * The figure on each bar, by item id.
   *
   * On the item rather than on the day: the figure used to sit in the day
   * cell, which meant a day with two bookings showed one number belonging to
   * neither. On the bar it is unambiguous, and the day keeps the room the
   * number was taking.
   */
  prices: ReadonlyMap<string, string>;
  /** Whose share the figures are; null for the trip itself. */
  badge: string | null;
  /**
   * Absent on a shared link, which shows the month and does not rearrange
   * it. The month arrows stay — reading the plan means looking at the days
   * around it — but the bars stop being handles.
   */
  edit?: MonthEdit;
  /** The planner's editor dialog. */
  children?: ReactNode;
}) {
  const readOnly = !edit;
  const tripMonth = startDate.slice(0, 7);
  const [month, setMonth] = useState(tripMonth);

  const items: CalendarItem[] = useMemo(
    () =>
      source
        .filter((i) => i.scheduledOn)
        .map((i) => ({
          id: i.id,
          title: i.title,
          category: i.category,
          scheduledOn: i.scheduledOn,
          endsOn: i.endsOn,
        })),
    [source]
  );

  const weeks = useMemo(() => monthWeeks(month), [month]);

  /**
   * Packing every week is pure work over memoised inputs, so it happens when
   * the month or the items change and not on every parent render — picking a
   * traveller used to re-sort and re-pack all six weeks.
   */
  const laidOut = useMemo(
    () =>
      weeks.map((week) => {
        // Every run is drawn. A day with six things on it shows six — the
        // week's row grows to fit rather than trading the tail for a "+3"
        // that has to be opened somewhere else to be read.
        const segments = layOutWeek(week, items);
        return { week, segments, lanes: laneCount(segments) };
      }),
    [weeks, items]
  );
  const byId = useMemo(() => new Map(source.map((i) => [i.id, i])), [source]);

  // Snapshotted once, not read during render: this component is rendered on
  // the server too, and a server in UTC against a reader six hours behind
  // would ring a different cell in each pass and hydrate mismatched.
  const [today] = useState(() => isoDay(new Date()));
  const [overDay, setOverDay] = useState<string | null>(null);

  const handleDrop = (payload: DragPayload, targetDay: string) => {
    const item = byId.get(payload.id);
    if (!edit || !item?.scheduledOn) return;
    const delta = daysBetween(payload.grabbedOn, targetDay);
    if (delta === 0) return;
    edit.move(item.id, {
      scheduledOn: shiftDay(item.scheduledOn, delta),
      endsOn: item.endsOn ? shiftDay(item.endsOn, delta) : null,
    });
  };

  /**
   * The day under the pointer, from the week's own width.
   *
   * Read from geometry rather than from a per-cell handler because the bars
   * sit on top of the cells: a drop over an existing bar would otherwise
   * never reach the day beneath it.
   */
  const dayUnder = (el: HTMLElement, clientX: number, week: string[]) => {
    const rect = el.getBoundingClientRect();
    const index = Math.floor(((clientX - rect.left) / rect.width) * 7);
    return week[Math.min(6, Math.max(0, index))];
  };
  const tripEnd = endDate ?? startDate;
  const inTrip = (day: string) => day >= startDate && day <= tripEnd;

  // A phone keeps to the trip's own weeks: a five-day trip used to bring
  // four empty rows with it. Only on a month the trip is in — one reached
  // with the arrows is shown whole, it was asked for — and never a week with
  // something on it, in the trip or not.
  const [wholeMonth, setWholeMonth] = useState(false);

  // A phone's bar holds about five letters. The day it is tapped on is
  // written out under the month: every item on it, whole, with its price.
  const [picked, setPickedDay] = useState(startDate);
  // A month reached with the arrows has no picked day in it yet: its first
  // day of the trip, or its first day, stands in until one is tapped.
  const pickedDay = useMemo(() => {
    const shown = laidOut.flatMap(({ week }) => week);
    if (shown.includes(picked)) return picked;
    const inMonth = shown.filter((day) => day.slice(0, 7) === month);
    return inMonth.find((day) => day >= startDate && day <= (endDate ?? startDate)) ?? inMonth[0] ?? picked;
  }, [laidOut, picked, month, startDate, endDate]);
  const pickedItems = useMemo(() => {
    const row = laidOut.find(({ week }) => week.includes(pickedDay));
    if (!row) return [];
    const index = row.week.indexOf(pickedDay);
    const seen = new Set<string>();
    return row.segments.filter((seg) => {
      if (index < seg.start || index >= seg.start + seg.span || seen.has(seg.item.id)) return false;
      seen.add(seg.item.id);
      return true;
    });
  }, [laidOut, pickedDay]);
  const monthHeading = useRef<HTMLDivElement>(null);
  const quiet = (week: string[], segments: unknown[]) =>
    segments.length === 0 && (week[6] < startDate || week[0] > tripEnd);
  const trimmed =
    !wholeMonth &&
    laidOut.some(({ week }) => week[6] >= startDate && week[0] <= tripEnd) &&
    laidOut.some(({ week, segments }) => quiet(week, segments));

  return (
    <Card>
      <CardHeader>
        {/* Same as the itinerary's: the badge sits under the month on a
            phone, where the month arrows already own the other end of the
            row. */}
        <CardTitle
          ref={monthHeading}
          as="h2"
          // Where "Show all" hands the focus when it goes away.
          tabIndex={-1}
          className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2"
        >
          <span>{formatMonthLong(`${month}-01`)}</span>
          {badge && (
            <Badge variant="outline" className="text-2xs font-normal">
              {badge}
            </Badge>
          )}
        </CardTitle>
        <CardAction>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Previous month"
              onClick={() => setMonth((m) => addMonths(m, -1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Next month"
              onClick={() => setMonth((m) => addMonths(m, 1))}
            >
              <ChevronRight />
            </Button>
            {/* Wandering off into empty months is the whole point of the
                arrows; this is the way back without counting clicks. */}
            <Button
              size="sm"
              variant="outline"
              className="ml-1"
              disabled={month === tripMonth}
              onClick={() => setMonth(tripMonth)}
            >
              <MapPin />
              Trip
            </Button>
          </div>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-1">
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((d) => (
            <Text key={d} className="relative truncate text-center text-2xs text-muted-foreground">
              <span aria-hidden className="sm:hidden">{d[0]}</span>
              <span aria-hidden className="hidden sm:inline">{d.slice(0, 3)}</span>
              <span className="sr-only">{d}</span>
            </Text>
          ))}
        </div>

        {laidOut.map(({ week, segments, lanes }) => {
          const cellHeight = Math.max(
            MIN_CELL,
            LANE_TOP + lanes * LANE_HEIGHT + 6
          );
          return (
            <div
              key={week[0]}
              className={cn("relative", trimmed && quiet(week, segments) && "hidden sm:block")}
              onDragOver={(e) => {
                if (readOnly || !e.dataTransfer.types.includes(DND_MIME)) return;
                // Without preventDefault the drop never fires at all.
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOverDay(dayUnder(e.currentTarget, e.clientX, week));
              }}
              onDragLeave={() => setOverDay(null)}
              onDrop={(e) => {
                const raw = e.dataTransfer.getData(DND_MIME);
                if (!raw) return;
                e.preventDefault();
                setOverDay(null);
                try {
                  handleDrop(JSON.parse(raw) as DragPayload, dayUnder(e.currentTarget, e.clientX, week));
                } catch {
                  // A payload we cannot read is a drag from somewhere else.
                }
              }}
            >
              <div className="grid grid-cols-7 gap-1">
                {week.map((day) => {
                  const thisMonth = day.slice(0, 7) === month;
                  return (
                    <div
                      key={day}
                      // Today is otherwise only a ring of colour.
                      aria-current={day === today ? "date" : undefined}
                      // A computed layout, not a spacing choice — see the
                      // constants above.
                      style={{ minHeight: cellHeight }}
                      onClick={() => setPickedDay(day)}
                      className={cn(
                        "flex flex-col rounded-md border p-1",
                        inTrip(day) ? "bg-card" : "bg-muted/30",
                        day === pickedDay && "max-sm:border-primary/60 max-sm:bg-primary/5",
                        day === today && "ring-2 ring-primary/40",
                        day === overDay && "bg-primary/10 ring-2 ring-primary"
                      )}
                    >
                      {/* The number is the day's own control for a screen
                          reader's touch: the cell around it holds the bars,
                          which are controls themselves. Out of the tab order,
                          where it would add a stop per day on a desktop. */}
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-pressed={day === pickedDay}
                        aria-label={dayLabel(day)}
                        className="self-start rounded-sm outline-none"
                      >
                        <Mono
                          className={cn(
                            "text-2xs tabular-nums",
                            !thisMonth && "text-muted-foreground/50",
                            thisMonth && inTrip(day) && "font-medium",
                            thisMonth && !inTrip(day) && "text-muted-foreground"
                          )}
                        >
                          {Number(day.slice(-2))}
                        </Mono>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* The bars ride over the day grid on a matching seven-column
                  track, which is the only way a run can cross a cell boundary
                  and read as one thing. */}
              {/* Exactly the day grid's geometry — same columns, same gap, and
                  no padding of its own. A `px-1` here took 8px off the width,
                  which made every track 1.1px narrower than the day it sits
                  over, so each badge drifted further left the later in the
                  week it fell. */}
              <div
                className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-x-1"
                style={{ top: LANE_TOP, rowGap: LANE_GAP }}
              >
                {segments.map((seg) => {
                  const meta = categoryMeta(seg.item.category);
                  const full = byId.get(seg.item.id);
                  const price = prices.get(seg.item.id);
                  // One booking, one price. Both halves of a there-and-back
                  // open a run, so printing it on each made a single
                  // $600–$800 fare read as $1,200–$1,600 on the month.
                  const showsPrice = price && seg.leg !== "back";
                  const label = showsPrice
                    ? `${seg.item.title} · ${price}`
                    : seg.leg === "back"
                      ? `${seg.item.title} · back`
                      : seg.item.title;
                  return (
                    <Tooltip key={`${seg.item.id}-${seg.start}-${seg.lane}`}>
                      <TooltipTrigger asChild>
                        <div
                          data-slot="calendar-bar"
                          // Focusable, or the dates and the price are
                          // pointer-only — and the focus-visible marquee rule
                          // in globals.css could never match.
                          tabIndex={0}
                          // A read-only bar is not a control, but its label
                          // still needs a role to be read out.
                          role={readOnly ? "note" : "button"}
                          aria-label={
                            readOnly ? seg.item.title : `Edit ${seg.item.title}`
                          }
                          onClick={edit ? () => edit.open(seg.item.id) : undefined}
                          onPointerDown={(e) => {
                            const box = e.currentTarget.getBoundingClientRect();
                            const into = Math.floor(((e.clientX - box.left) / box.width) * seg.span);
                            setPickedDay(week[seg.start + Math.min(Math.max(into, 0), seg.span - 1)]);
                          }}
                          onKeyDown={
                            edit
                              ? (e) => {
                                  if (e.key !== "Enter" && e.key !== " ") return;
                                  e.preventDefault();
                                  edit.open(seg.item.id);
                                }
                              : undefined
                          }
                          style={{
                            gridRow: seg.lane + 1,
                            height: LANE_HEIGHT - LANE_GAP,
                          }}
                          className={cn(
                            "group/bar pointer-events-auto flex min-w-0 items-center gap-1 overflow-hidden px-1",
                            // Focusable either way (see tabIndex), so the ring
                            // is too — the shared page's bars had no focus mark.
                            "outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            !readOnly && "cursor-pointer",
                            edit?.busy && "opacity-60",
                            meta.bar,
                            COL_START[seg.start],
                            COL_SPAN[seg.span - 1],
                            // Always inset by the same hair at both ends, so a
                            // badge never sits hard against a cell's border and
                            // two of them never disagree about where a day
                            // begins. Weeks are separate rows, so there is no
                            // continuity to preserve across the boundary — the
                            // square corner is the cue that a run carries on.
                            "mx-0.5",
                            seg.opensRun ? "rounded-l-sm" : "rounded-l-none",
                            seg.closesRun ? "rounded-r-sm" : "rounded-r-none"
                          )}
                        >
                          {/* Only the icon drags — the rest of the bar is the
                              click target. Same disambiguation the finance
                              calendar uses: grab the glyph, tap anywhere else
                              to edit. */}
                          <span
                            draggable={!readOnly}
                            // Pointer-only affordance; the keyboard path is
                            // the edit dialog the bar itself opens.
                            aria-hidden
                            onClick={(e) => e.stopPropagation()}
                            onDragStart={(e) => {
                              const payload: DragPayload = {
                                id: seg.item.id,
                                grabbedOn: dayUnder(
                                  e.currentTarget.closest("div.relative") as HTMLElement,
                                  e.clientX,
                                  week
                                ),
                              };
                              e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
                              e.dataTransfer.effectAllowed = "move";
                              e.stopPropagation();
                            }}
                            className={cn(
                              // Hidden on a phone: 14px of a 46px bar is a
                              // third of the room the name needs, and the
                              // colour already says which category it is.
                              "hidden shrink-0 sm:block",
                              !readOnly && "cursor-grab active:cursor-grabbing"
                            )}
                          >
                            <meta.Icon className="size-3" />
                          </span>
                          {seg.opensRun && (
                            // Title and price are one label, not two boxes
                            // competing for a bar that can be a single day
                            // wide. Pinned to the right, the price ate the
                            // title whole — a flight read "$600 ~ $" and never
                            // said where it went.
                            //
                            // Shown at every size: a one-day bar on a phone
                            // fits about five characters, which still beats a
                            // coloured stripe with nothing on it.
                            //
                            // `flex-1`, or the box shrinks to nothing — with
                            // only `min-w-0` it measures 0, MarqueeText reads
                            // that as overflow, gives the text `w-max`, and
                            // the box it lives in stays 0 wide forever.
                            <MarqueeText className="min-w-0 flex-1 text-2xs font-medium leading-none">
                              {label}
                            </MarqueeText>
                          )}
                        </div>
                      </TooltipTrigger>
                      {/* The design system's tooltip, not the browser's
                          `title`: it appears at once instead of after a
                          second, and it can hold more than one line. */}
                      <TooltipContent side="top" className="max-w-64">
                        <span className="block font-medium">{seg.item.title}</span>
                        {price && <span className="block tabular-nums">{price}</span>}
                        <span className="block opacity-80">
                          {seg.leg !== "only"
                            ? `Out ${dayLabel(full?.scheduledOn)}, back ${dayLabel(full?.endsOn)}`
                            : full?.endsOn && full.endsOn !== full.scheduledOn
                              ? `${dayLabel(full.scheduledOn)} – ${dayLabel(full.endsOn)}`
                              : dayLabel(full?.scheduledOn)}
                        </span>
                      </TooltipContent>
                    </Tooltip>
                  );
                })}

              </div>
            </div>
          );
        })}
        {trimmed && (
          <Button
            variant="ghost"
            size="sm"
            className="self-center sm:hidden"
            onClick={() => {
              // The button leaves with the click; the focus would go with it.
              monthHeading.current?.focus();
              setWholeMonth(true);
            }}
          >
            Show all of {formatMonthLong(`${month}-01`)}
          </Button>
        )}

        <section aria-label="Items on the selected day" className="mt-2 flex flex-col gap-1 border-t pt-3 sm:hidden">
          <Heading level="h6" as="h3" aria-live="polite">
            {dayLabel(pickedDay)}
          </Heading>
          {pickedItems.length === 0 ? (
            <Text variant="small">Nothing planned on this day.</Text>
          ) : (
            <ul className="flex flex-col">
              {pickedItems.map((seg) => {
                const meta = categoryMeta(seg.item.category);
                const price = prices.get(seg.item.id);
                const full = byId.get(seg.item.id);
                const through =
                  full?.endsOn && full.endsOn !== full.scheduledOn
                    ? `${dayLabel(full.scheduledOn)} – ${dayLabel(full.endsOn)}`
                    : meta.label;
                const row = (
                  <>
                    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg", meta.tint)}>
                      <meta.Icon className="size-4" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{seg.item.title}</span>
                      <span className="truncate text-2xs text-muted-foreground">{through}</span>
                    </span>
                    {price && <Mono className="shrink-0 text-sm">{price}</Mono>}
                  </>
                );
                return (
                  <li key={seg.item.id}>
                    {edit ? (
                      <button
                        type="button"
                        aria-label={`Edit ${seg.item.title}`}
                        onClick={() => edit.open(seg.item.id)}
                        className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {row}
                      </button>
                    ) : (
                      <div className="flex min-h-12 items-center gap-3 px-1">{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </CardContent>

      {children}
    </Card>
  );
}

/** The planner's month: costed for the selected traveller, and every bar a handle. */
export function TripCalendar({
  trip,
  partySize = 1,
  viewer = null,
}: {
  trip: CalendarTrip;
  partySize?: number;
  viewer?: ItineraryViewer | null;
}) {
  /** Only what the selected traveller is part of; the whole plan otherwise. */
  const mine = useMemo(() => viewerItems(trip.items, viewer), [trip.items, viewer]);
  const byId = useMemo(() => new Map(trip.items.map((i) => [i.id, i])), [trip.items]);

  const prices = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of trip.items) {
      if (item.price === null) continue;
      const c = readerCost(item, partySize, viewer);
      if (c.high > 0) map.set(item.id, moneyRange(c.low, c.high, trip.currency));
    }
    return map;
  }, [trip.items, partySize, viewer, trip.currency]);

  const [editing, setEditing] = useState<TripItemWithStops | null>(null);
  const [isMoving, startMove] = useTransition();

  const edit: MonthEdit = {
    open: (itemId) => {
      const full = byId.get(itemId);
      if (full) setEditing(full);
    },
    move: (itemId, dates) => {
      startMove(async () => {
        const res = await moveTripItemAction(trip.id, { id: itemId, ...dates });
        if (res.success) {
          toast.success(`Moved to ${dayLabel(dates.scheduledOn)}`);
        } else {
          toast.error(res.error);
        }
      });
    },
    busy: isMoving,
  };

  return (
    <MonthCalendar
      startDate={trip.startDate}
      endDate={trip.endDate}
      items={mine}
      prices={prices}
      badge={viewer ? (viewer.isYou ? "your share" : `${viewer.name}'s share`) : null}
      edit={edit}
    >
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.title}</DialogTitle>
            <DialogDescription>
              Change the details, the dates or the price.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <ItemForm
              tripId={trip.id}
              item={editing}
              defaultDate={editing.scheduledOn}
              currency={trip.currency}
              travellers={trip.members}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </MonthCalendar>
  );
}

/**
 * The month on a share link: the same calendar with nothing to press.
 *
 * Its props are `SharedCalendarTrip` and nothing wider, because they are
 * serialised into a page anybody holding the link can open. Each figure was
 * worked out on the server, so what it was worked out from never arrives —
 * and on a link without prices there is no figure at all.
 */
export function SharedTripCalendar({
  trip,
  viewerName,
}: {
  trip: SharedCalendarTrip;
  /** The traveller a scoped link costs the month for. */
  viewerName: string | null;
}) {
  const prices = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of trip.items) {
      if (item.cost && item.cost.high > 0) {
        map.set(item.id, moneyRange(item.cost.low, item.cost.high, trip.currency));
      }
    }
    return map;
  }, [trip.items, trip.currency]);

  return (
    <MonthCalendar
      startDate={trip.startDate}
      endDate={trip.endDate}
      items={trip.items}
      prices={prices}
      badge={viewerName ? `${viewerName}'s share` : null}
    />
  );
}
