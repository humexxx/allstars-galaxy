"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Image as ImageIcon,
  MapPin,
  MapPinPlus,
  Plane,
  Plus,
  Share2,
} from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { STAGGER_MS } from "@/components/ui/motion-clock";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { daysBetween } from "@/lib/travel/calendar";
import { deferred, preloadOn, useReturnFocus, useWarm } from "@/components/ui/deferred";
import { cn } from "@/lib/utils";
import { formatDayRange } from "@/lib/utils/date";
import { formatTripMoney, moneyRange } from "@/lib/travel/format";
import { MAX_BUNDLE_TRIPS } from "@/lib/travel/limits";
import type { Trip, TripProgress } from "@/types/travel";

import { estimateBand, paidMeter } from "./paid-meter";
import { TripsCalendar } from "./trips-calendar";
import { NEW_TRIP_PATH, tripPath } from "./trip-paths";
import { TripPhoto } from "./trip-photo";
import { TripsShareDialog, preloadTripsShare } from "./trips-share-dialog";
import { PendingBadge, reviveTrip, usePendingProposal } from "./assistant/pending-preview";
import { TravelMapView } from "./map/map-view";
import { useTravelMap } from "./map/use-travel-map";
import { ThumbBar } from "@/components/portal/thumb-bar";

// The form behind one button of the Map view: it brings zod, react-hook-form
// and the day picker, which nothing else on this page needs.
const loadLogVisit = (): Promise<typeof import("./map/log-visit-dialog")> => import("./map/log-visit-dialog");
const LogVisitDialog = deferred(() => loadLogVisit().then((mod) => mod.LogVisitDialog));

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
function LogVisitButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }) {
  return (
    <Button
      variant="outline"
      onClick={(e) => onOpen(e.currentTarget)}
      {...preloadOn(loadLogVisit)}
      title="Log a place you've been"
    >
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
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary-fill px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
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
  // Mounted by its first opening and kept, so its way out is animated too.
  const [logMounted, setLogMounted] = useState(false);
  const { rememberOpener, onCloseAutoFocus } = useReturnFocus();
  const openLogVisit = (opener: HTMLElement): void => {
    rememberOpener(opener);
    setLogging(true);
    setLogMounted(true);
  };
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
  const nothingYet = trips.length === 0 && !logged && visitCount === 0 && proposed.length === 0;
  useWarm(loadLogVisit, view === "map" || nothingYet);
  const logVisit = logMounted && (
    <LogVisitDialog
      open={logging}
      onOpenChange={setLogging}
      onCloseAutoFocus={onCloseAutoFocus}
      onLogged={() => {
        setLogging(false);
        setLogged(true);
        refreshMap();
        // Where it just landed.
        setView("map");
      }}
    />
  );

  if (nothingYet) {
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
              <LogVisitButton onOpen={openLogVisit} />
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
                <ThumbBar>{view === "map" ? <LogVisitButton onOpen={openLogVisit} /> : <NewTripButton />}</ThumbBar>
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
              reads over snow and over night alike. It arrives and leaves by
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
  // One element in and out of picking: swapping the link for a button remounted
  // the card, so its bar filled again and its photo reloaded on every press.
  const blocked = full && !picked;
  const pick = (event: React.SyntheticEvent): void => {
    event.preventDefault();
    onPick?.(trip.id);
  };
  return (
    <Link
      href={tripPath(trip.id)}
      {...(picking && {
        role: "checkbox",
        "aria-checked": picked,
        // Still focusable when the set is full: what it says is why it will not take another.
        "aria-disabled": blocked,
        "aria-label": `${trip.title}, ${formatDayRange(trip.startDate, trip.endDate)}`,
        onClick: pick,
        // A link answers Enter by itself; a checkbox answers Space.
        onKeyDown: (event: React.KeyboardEvent) => {
          if (event.key === " ") pick(event);
        },
      })}
      className={cn(
        "group block h-full",
        picking &&
          "rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        picking && blocked && "cursor-not-allowed opacity-60"
      )}
    >
      {body}
    </Link>
  );
}
