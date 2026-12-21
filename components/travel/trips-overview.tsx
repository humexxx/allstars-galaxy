"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  MapPin,
  MapPinPlus,
  Plane,
  Plus,
  Share2,
} from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { STAGGER_MS } from "@/components/finance/dashboard-motion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import {
  addMonths,
  daysBetween,
  laneCount,
  layOutTrips,
  monthWeeks,
  type PackedRun,
} from "@/lib/travel/calendar";
import { cn } from "@/lib/utils";
import { formatDay, formatDayRange, formatMonthLong } from "@/lib/utils/date";
import { MAX_BUNDLE_TRIPS } from "@/schemas/travel";
import { formatTripMoney, moneyRange } from "@/lib/travel/format";
import type { Trip, TripProgress } from "@/types/travel";

import { estimateBand, paidMeter } from "./paid-meter";
import { TripPhoto } from "./trip-photo";
import { TripsShareDialog, preloadTripsShare } from "./trips-share-dialog";
import { PendingBadge, reviveTrip, usePendingProposal } from "./assistant/pending-preview";
import { LogVisitDialog } from "./map/log-visit-dialog";
import { TravelMapView } from "./map/map-view";
import { useTravelMap } from "./map/use-travel-map";
import { ThumbBar } from "@/components/portal/thumb-bar";

type TripsOverviewProps = {
  trips: Trip[];
  /** Places logged as visited outside any trip: with some, there is a map to show even with no trips. */
  visitCount?: number;
  /**
   * Today as YYYY-MM-DD, decided once by the server. Reading the clock here
   * rendered "Tomorrow" on the server and "In 2 days" in the browser either
   * side of midnight, and React threw the page's markup away over it.
   */
  today: string;
  /** Cost and paid so far of the trips still ahead, by trip id. */
  progress?: Record<string, TripProgress>;
};


const NEW_TRIP_PATH = "/portal/entertainment/travel-planner/new";

/**
 * A card's beat in its row, for the grid's two-column and three-column
 * widths (the class picks the one in force): a row's bars grow left to
 * right. One column has no row to cross, and no beat.
 */
export function columnBeat(index: number): React.CSSProperties {
  return {
    "--at-2": `${(index % 2) * STAGGER_MS}ms`,
    "--at-3": `${(index % 3) * STAGGER_MS}ms`,
  } as React.CSSProperties;
}

function tripPath(id: string): string {
  return `/portal/entertainment/travel-planner/${id}`;
}

function newTripWithDate(isoDate: string): string {
  return `${NEW_TRIP_PATH}?startDate=${isoDate}`;
}

/**
 * The pill on a trip's cover, on the reader's calendar.
 *
 * A trip under way says when it ends — it used to count from its START, so a
 * week in the cloud forest that began on Monday read "2 days ago" on
 * Wednesday, as if it were over. A past trip counts from its last day, in
 * months once it is a month gone, like the upcoming side does.
 */
export function relativeDays(trip: Pick<Trip, "startDate" | "endDate">, today: string): string {
  const lastDay = trip.endDate ?? trip.startDate;
  const untilStart = daysBetween(today, trip.startDate);
  if (untilStart > 0) {
    if (untilStart === 1) return "Tomorrow";
    if (untilStart <= 30) return `In ${untilStart} days`;
    return `In ${Math.round(untilStart / 30)} mo`;
  }
  const untilEnd = daysBetween(today, lastDay);
  if (untilEnd >= 0) {
    if (untilStart === 0) return "Starts today";
    if (untilEnd === 0) return "Ends today";
    if (untilEnd === 1) return "Ends tomorrow";
    return `Ends in ${untilEnd} days`;
  }
  const since = -untilEnd;
  if (since === 1) return "Yesterday";
  if (since <= 30) return `${since} days ago`;
  return `${Math.round(since / 30)} mo ago`;
}

function partition(trips: Trip[], today: string): { upcoming: Trip[]; past: Trip[] } {
  const upcoming: Trip[] = [];
  const past: Trip[] = [];
  for (const t of trips) {
    const lastDay = t.endDate ?? t.startDate;
    if (lastDay >= today) upcoming.push(t);
    else past.push(t);
  }
  upcoming.sort((a, b) => a.startDate.localeCompare(b.startDate));
  past.sort((a, b) => b.startDate.localeCompare(a.startDate));
  return { upcoming, past };
}

const TITLE = "Travel Planner";

/**
 * The page's one "New trip": in the header beside the List / Calendar switch,
 * or in the empty state when there is nothing to switch between. The calendar
 * used to carry a second one under the month.
 */
function NewTripButton({ className }: { className?: string }) {
  return (
    <Button asChild className={className}>
      <Link href={NEW_TRIP_PATH}>
        <Plus />
        New trip
      </Link>
    </Button>
  );
}

/**
 * "I have been somewhere": a place for the map from before the trips were
 * kept here. The Map view's one action, and the empty page's second.
 */
function LogVisitButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" onClick={onClick} title="Log a place you've been">
      <MapPinPlus />
      Log a visit
    </Button>
  );
}

/**
 * "Send these together": turns the cards into things to pick, for one link or
 * one message covering several trips.
 */
function SelectTripsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" onClick={onClick} title="Share several trips">
      <Share2 />
      Share trips
    </Button>
  );
}

/**
 * The header's actions while trips are being picked: how many, the way out,
 * and Share — in the place of the buttons they stand in for, so nothing
 * floats over the cards. Sharing one trip is what its own page is for, so the
 * button waits for a second.
 */
function SelectionActions({
  count,
  onShare,
  onCancel,
}: {
  count: number;
  onShare: () => void;
  onCancel: () => void;
}) {
  return (
    // As tall as the buttons it stands in for (h-10): a pill two pixels
    // taller pushed the whole list down every time picking opened.
    // One pill for the three of them: loose in the header, a grey sentence
    // and two buttons read as leftovers of the row rather than as a mode.
    <div
      role="group"
      aria-label="Trips to share"
      className="ml-auto flex w-full min-w-0 animate-in items-center sm:w-auto h-10 gap-1 rounded-full border bg-card pr-1 pl-3 shadow-xs fade-in zoom-in-95 duration-200 max-md:h-12 max-md:shadow-lg"
    >
      <Text as="p" role="status" className="mr-1 flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm">
        {count > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
            {count}
          </span>
        )}
        <span className={cn("truncate", count < 2 ? "text-muted-foreground" : "font-medium")}>
          {count === 0
            ? "Pick two or more"
            : count === 1
              ? "picked · one more"
              : count >= MAX_BUNDLE_TRIPS
                ? "picked · the most"
                : "picked"}
        </span>
      </Text>
      <Button variant="ghost" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button size="sm" onClick={onShare} disabled={count < 2}>
        <Share2 />
        Share
      </Button>
    </div>
  );
}

/**
 * The whole trips page under the shell: its header, then the list or the
 * month. The switch sits in the header row, next to the title, rather than on
 * a row of its own above the content.
 */
export function TripsOverview({ trips, visitCount = 0, today, progress }: TripsOverviewProps) {
  const [view, setView] = useState("list");
  const [logging, setLogging] = useState(false);
  // Bumped when a visit is logged or removed: the map on screen is out of date.
  const [mapVersion, setMapVersion] = useState(0);
  const [logged, setLogged] = useState(visitCount > 0);
  // Places the assistant proposes to log are shown where they will land: the
  // map opens once for each such proposal, and the reader may still leave it.
  const pending = usePendingProposal();
  const proposed = pending?.visits ?? [];
  const proposal = proposed.length > 0 ? pending!.id : null;
  const [shownProposal, setShownProposal] = useState<string | null>(null);
  if (proposal !== shownProposal) {
    setShownProposal(proposal);
    if (proposal) setView("map");
  }
  // Asked for on the Map's first opening and kept, so coming back to it is instant.
  // The page's own numbers are part of the version: the assistant logs a
  // visit or adds a trip without this component hearing of it.
  const map = useTravelMap(view === "map", `${mapVersion}|${visitCount}|${trips.length}`);
  // A trip the assistant proposes takes its place among the others before it
  // exists, so it is seen arriving; its card opens the preview of its page.
  const fresh = pending?.previews.find((p) => p.isNew && p.trip) ?? null;
  const freshId = fresh?.tripId ?? null;
  const [shownFresh, setShownFresh] = useState<string | null>(null);
  if (freshId !== shownFresh) {
    setShownFresh(freshId);
    if (freshId) setView("list");
  }
  const listed = useMemo(
    () => (fresh?.trip ? [...trips.filter((t) => t.id !== fresh.tripId), reviveTrip(fresh.trip)] : trips),
    [trips, fresh]
  );
  const { upcoming, past } = useMemo(() => partition(listed, today), [listed, today]);

  // Picking trips to share together. Null is the ordinary list, where a card
  // opens its trip; a set — empty at first — is the list as things to pick.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  // Picking has been opened at least once: its way out is animated, the
  // page's first paint is not.
  const [hasPicked, setHasPicked] = useState(false);
  const [sharing, setSharing] = useState(false);
  const selecting = picked !== null && view === "list";
  // In the list's own order, so the dialog and the message read as the page does.
  const pickedIds = useMemo(
    () => [...upcoming, ...past].filter((trip) => picked?.has(trip.id)).map((trip) => trip.id),
    [upcoming, past, picked]
  );
  const togglePick = (id: string): void =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BUNDLE_TRIPS) next.add(id);
      return next;
    });
  useEffect(() => {
    if (!selecting || sharing) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, sharing]);

  const refreshMap = (): void => setMapVersion((v) => v + 1);
  const logVisit = (
    <LogVisitDialog
      open={logging}
      onOpenChange={setLogging}
      onLogged={() => {
        setLogging(false);
        setLogged(true);
        refreshMap();
        // Where it just landed.
        setView("map");
      }}
    />
  );

  if (trips.length === 0 && !logged && visitCount === 0 && proposed.length === 0) {
    return (
      <>
        <PageHeader title={TITLE} />
        <EmptyState
          variant="card"
          icon={Plane}
          title="No trips yet"
          description="Create your first trip to start planning destinations, dates and bookings — or log the places you have already been and watch your map fill in."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <NewTripButton />
              <LogVisitButton onClick={() => setLogging(true)} />
            </div>
          }
        />
        {logVisit}
      </>
    );
  }

  return (
    // `flex-1` down to the calendar, which fills what the shell leaves of the
    // window. The list just sits at the top of the same box.
    <Tabs
      value={view}
      // Picking trips is the list's: leaving it ends it, or the list came back as checkboxes.
      onValueChange={(next) => {
        setView(next);
        setPicked(null);
      }}
      className="flex flex-1 flex-col gap-6"
    >
      <PageHeader
        title={TITLE}
        actions={
          <>
            {/* "List", not "Upcoming": the panel holds the past trips too, and
                a tab called Upcoming with a Past section inside it
                contradicted itself. Same words as the trip page's own List /
                Calendar switch. */}
            <TabsList>
              <TabsTrigger value="list">List</TabsTrigger>
              <TabsTrigger value="calendar">Calendar</TabsTrigger>
              <TabsTrigger value="map">Map</TabsTrigger>
            </TabsList>
            {/* Pushed to the far end on a phone, where the actions get a row
                of their own under the title. */}
            {selecting ? (
              <ThumbBar>
                <SelectionActions count={pickedIds.length} onShare={() => setSharing(true)} onCancel={() => setPicked(null)} />
              </ThumbBar>
            ) : (
              <div
                className={cn(
                  "ml-auto flex items-center gap-2",
                  // Back from picking: the buttons return the way the pill
                  // came, instead of snapping into its place.
                  hasPicked && "animate-in fade-in zoom-in-95 duration-200"
                )}
              >
                {/* Each view offers what is done on it, and nothing else: the
                    cards are shared and added to, the month is planned on, and
                    the map is where a place already visited goes. */}
                {view === "list" && trips.length > 1 && (
                  <SelectTripsButton
                    onClick={() => {
                      setPicked(new Set());
                      setHasPicked(true);
                      void preloadTripsShare();
                    }}
                  />
                )}
                <ThumbBar>{view === "map" ? <LogVisitButton onClick={() => setLogging(true)} /> : <NewTripButton />}</ThumbBar>
              </div>
            )}
          </>
        }
      />

      <TabsContent value="list" className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <Eyebrow asChild>
            <h2>Upcoming</h2>
          </Eyebrow>
          <TripGrid
            trips={upcoming}
            today={today}
            progress={progress}
            empty={{ title: "No upcoming trips", description: "Create one to start planning." }}
            picked={selecting ? picked : null}
            leaving={hasPicked && !selecting}
            proposedId={freshId}
            onPick={togglePick}
          />
        </section>
        {past.length > 0 && (
          <section className="flex flex-col gap-3">
            <Eyebrow asChild>
              <h2>Past</h2>
            </Eyebrow>
            <TripGrid trips={past} today={today} dimmed picked={selecting ? picked : null}
            leaving={hasPicked && !selecting}
            proposedId={freshId} onPick={togglePick} />
          </section>
        )}
      </TabsContent>

      <TabsContent value="calendar" className="flex flex-col">
        <TripsCalendar trips={trips} today={today} />
      </TabsContent>

      <TabsContent value="map" className="flex flex-col">
        <TravelMapView state={map} onChanged={refreshMap} proposed={proposed} settling={pending?.settling ?? false} />
      </TabsContent>
      {logVisit}
      {pickedIds.length > 1 && (
        <TripsShareDialog tripIds={pickedIds} open={sharing} onOpenChange={setSharing} />
      )}
    </Tabs>
  );
}

/**
 * Cards that change place slide to it. When the list of ids changes — a trip
 * the assistant proposes opens among them, or leaves — every card that was
 * already there starts from where it stood. Places are read from the layout,
 * not the screen, so scrolling and a card's own entrance do not count as moves.
 */
function useMovingCards(ids: string): React.RefObject<HTMLDivElement | null> {
  const grid = useRef<HTMLDivElement>(null);
  const places = useRef<{ ids: string; at: Map<string, { x: number; y: number }> }>({ ids, at: new Map() });
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const names = ids.split(",");
    const at = new Map<string, { x: number; y: number }>();
    const cards = [...el.children] as HTMLElement[];
    cards.forEach((card, index) => at.set(names[index], { x: card.offsetLeft, y: card.offsetTop }));
    const before = places.current;
    places.current = { ids, at };
    if (before.ids === ids || before.at.size === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cards.forEach((card, index) => {
      const was = before.at.get(names[index]);
      const now = at.get(names[index]);
      if (!was || !now || typeof card.animate !== "function") return;
      const dx = was.x - now.x;
      const dy = was.y - now.y;
      if (dx === 0 && dy === 0) return;
      card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 520,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      });
    });
  }, [ids]);
  return grid;
}

function TripGrid({
  trips,
  today,
  empty,
  dimmed = false,
  picked = null,
  leaving = false,
  proposedId = null,
  progress,
  onPick,
}: {
  trips: Trip[];
  today: string;
  progress?: Record<string, TripProgress>;
  empty?: { title: string; description?: string };
  dimmed?: boolean;
  /** The trips picked to share together; null while the cards open their trips. */
  picked?: ReadonlySet<string> | null;
  /** Picking has just been left; see `TripCard`. */
  leaving?: boolean;
  /** The trip the assistant proposes, not saved yet. */
  proposedId?: string | null;
  onPick?: (id: string) => void;
}): React.ReactElement | null {
  const grid = useMovingCards(trips.map((trip) => trip.id).join());
  if (trips.length === 0) {
    if (!empty) return null;
    return (
      <EmptyState icon={CalendarDays} title={empty.title} description={empty.description} />
    );
  }
  return (
    <div ref={grid} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {trips.map((trip, index) => (
        <TripCard
          key={trip.id}
          index={index}
          proposed={trip.id === proposedId}
          trip={trip}
          today={today}
          money={progress?.[trip.id]}
          dimmed={dimmed}
          picked={picked ? picked.has(trip.id) : null}
          leaving={leaving}
          full={picked !== null && picked.size >= MAX_BUNDLE_TRIPS}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

function TripCard({
  trip,
  index = 0,
  today,
  dimmed = false,
  picked = null,
  leaving = false,
  proposed = false,
  full = false,
  money,
  onPick,
}: {
  trip: Trip;
  /** Its place in the grid: a row's bars grow left to right. */
  index?: number;
  today: string;
  /** Absent on a trip with nothing priced, and on one that is over. */
  money?: TripProgress;
  dimmed?: boolean;
  /** Whether it is picked to share; null while the card opens its trip. */
  picked?: boolean | null;
  /** Picking has just been left: the pick mark goes out instead of vanishing. */
  leaving?: boolean;
  /** The assistant proposes it: not saved yet, and it opens its preview. */
  proposed?: boolean;
  /** No room for another pick. */
  full?: boolean;
  onPick?: (id: string) => void;
}) {
  const picking = picked !== null;
  const meter = money && paidMeter(money.paid, money.low, money.high);
  const body = (
      <Card
        className={cn(
          "h-full overflow-hidden pt-0 ring-1 ring-transparent transition-shadow duration-300 group-hover:ring-foreground/25",
          picked && "ring-2 ring-primary hover:ring-primary",
          proposed && "ring-2 ring-primary/50 hover:ring-primary/50"
        )}
      >
        <div
          // A past trip greys its photo, not the card: dimming the whole card
          // took its grey details under 3:1.
          className={cn("relative aspect-video w-full overflow-hidden bg-muted", dimmed && "grayscale")}
          // The trip colour under the photo too: it is what shows if the
          // cover link has died.
          style={{ backgroundColor: trip.color }}
        >
          {trip.coverPhotoUrl ? (
            <TripPhoto
              src={trip.coverPhotoUrl}
              alt={`${trip.title} cover photo`}
              sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
              fallback="none"
              // The pointer's answer is inside the frame: the photo draws
              // nearer and the arrow steps forward. The card itself stays put.
              className="transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-white/70">
              <ImageIcon className="size-10" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 to-transparent" />
          {/* Dark and translucent rather than a Badge variant: it sits on a
              photograph, where any theme tint is unreadable. */}
          {/* /60, not /40: over a snowfield the lighter pill was white on
              light grey, about 2.8:1. */}
          <div className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
            {relativeDays(trip, today)}
          </div>
          {proposed && <PendingBadge mark="add" className="absolute left-3 top-3 bg-card shadow-sm" />}
          {/* The box a checkbox is, on a photograph: solid either way, so it
              reads over snow and over night alike. The card is another
              element in and out of picking, so the mark arrives and leaves by
              an animation of its own; before any picking there is none. */}
          {(picking || leaving) && (
            <span
              aria-hidden
              className={cn(
                "absolute left-3 top-3 flex size-6 items-center justify-center rounded-full ring-2 ring-white transition-colors duration-200 motion-reduce:animate-none",
                picked ? "bg-primary-fill text-primary-foreground" : "bg-black/60 backdrop-blur-sm",
                picking
                  ? "animate-in fade-in zoom-in-50"
                  : "animate-out fade-out zoom-out-50 fill-mode-forwards motion-reduce:hidden"
              )}
            >
              {picked && <Check className="assistant-pop size-4" />}
            </span>
          )}
        </div>
        <CardContent className="flex flex-1 flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            {/* Two lines: a trip name is long by nature, and one line cut
                "Islandia, Finlandia & Tomorrowland Winter" at the comma. */}
            <Heading level="h6" as="h3" className="line-clamp-2">
              {trip.title}
            </Heading>
            {!picking && (
              <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-[translate,color] duration-300 ease-out group-hover:translate-x-1 group-hover:text-foreground" />
            )}
          </div>
          {trip.destination && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" />
              <span className="line-clamp-1">{trip.destination}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDays className="size-3.5 shrink-0" />
            <Mono>{formatDayRange(trip.startDate, trip.endDate)}</Mono>
          </div>
          {money && meter && (
            // Pinned to the foot, so the bars of a row line up whatever the
            // titles above them run to.
            <div className="mt-auto flex flex-col gap-1.5 border-t pt-3">
              <Progress
                value={meter.fill}
                aria-label="Paid so far"
                className="h-1 bg-foreground/10 sm:[--chart-at:var(--at-2)] xl:[--chart-at:var(--at-3)]"
                style={{ ...estimateBand(meter.low), ...columnBeat(index) }}
              />
              {/* Wraps rather than cuts: half a figure is worse than two lines. */}
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span className="shrink-0">
                  <Mono className="text-foreground">{formatTripMoney(money.paid, trip.currency)}</Mono> paid
                </span>
                <span>
                  of <Mono>{moneyRange(money.low, money.high, trip.currency)}</Mono>
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
  );
  // `h-full` on both: the grid stretches the link to the row's height, and
  // a card that did not follow it left a short card hanging beside a tall
  // one whose title ran to two lines.
  if (proposed) {
    return (
      <Link
        href={tripPath("preview")}
        data-pending-trip
        className="group block h-full animate-in duration-500 ease-out fade-in zoom-in-90 motion-reduce:animate-none"
      >
        {body}
      </Link>
    );
  }
  if (picking) {
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={picked}
        // Still focusable when the set is full: what it says is why it will not take another.
        aria-disabled={full && !picked}
        aria-label={`${trip.title}, ${formatDayRange(trip.startDate, trip.endDate)}`}
        onClick={() => onPick?.(trip.id)}
        className={cn(
          "group block h-full w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          full && !picked && "cursor-not-allowed opacity-60"
        )}
      >
        {body}
      </button>
    );
  }
  return (
    <Link href={tripPath(trip.id)} className="group block h-full">
      {body}
    </Link>
  );
}

// ---------- Calendar ----------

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
