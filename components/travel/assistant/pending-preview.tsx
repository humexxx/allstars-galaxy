"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TripItemWithStops, TripWithRelations, VisitArea } from "@/types/travel";
import type { TravelMark, TripPreview } from "@/types/travel-assistant";

/**
 * A proposal the user has not decided on yet, drawn on the pages themselves.
 *
 * The assistant (in the Travel Planner's layout) provides it; the trip page
 * reads it and renders the trip as the proposal would leave it, with each
 * pending row lit up. Applying or discarding from the page goes back through
 * the same handlers the chat uses.
 */
/** A place the proposal logs or removes, with the areas the map fills for it. */
export type PendingVisit = {
  id: string;
  action: "add" | "remove";
  title: string;
  detail?: string;
  places: VisitArea[];
};

export type PendingProposal = {
  id: string;
  summary: string;
  previews: TripPreview[];
  /** Places already visited that it logs or removes: drawn on the trips' map, which has no trip page. */
  visits: PendingVisit[];
  /** How many rows it touches, for the review bar. */
  count: number;
  applying: boolean;
  /**
   * Applied a moment ago: the preview stays on the page for `SETTLE_MS` while
   * its marks turn into the saved thing, instead of blinking out.
   */
  settling: boolean;
  apply: () => void;
  discard: () => void;
};

/** How long an applied proposal takes to settle into the page. */
export const SETTLE_MS = 1200;

const ProposalContext = createContext<PendingProposal | null>(null);
export const PendingProposalProvider = ProposalContext.Provider;

export function usePendingProposal(): PendingProposal | null {
  return useContext(ProposalContext);
}

/** The preview of one trip, when the open proposal touches it. */
export function useTripPreview(tripId: string): TripPreview | null {
  const proposal = useContext(ProposalContext);
  return proposal?.previews.find((p) => p.tripId === tripId) ?? null;
}

/**
 * A trip the assistant just created, as its preview drew it, under the id it
 * was saved with. The saved trip's page takes a moment to arrive; until it
 * does, its loading state shows this instead of a skeleton, so applying a new
 * trip does not look like the page being loaded again.
 */
export type TripHandOver = { tripId: string; trip: TripWithRelations };

const HandOverContext = createContext<TripHandOver | null>(null);
export const TripHandOverProvider = HandOverContext.Provider;

export function useTripHandOver(tripId: string | undefined): TripWithRelations | null {
  const handOver = useContext(HandOverContext);
  return handOver && handOver.tripId === tripId ? handOver.trip : null;
}

const MarksContext = createContext<TripPreview | null>(null);

/**
 * Makes one trip's marks available to every row the trip page draws, and
 * brings the first of them into view when a proposal lands on the page — a
 * change at the bottom of a long itinerary is otherwise easy to miss.
 */
export function PendingMarks({ preview, children }: { preview: TripPreview | null; children: ReactNode }) {
  const proposal = useContext(ProposalContext);
  const proposalId = proposal?.id;
  const settling = proposal?.settling ?? false;
  // What the proposal removed closes up as it is applied. Measured, because a
  // row with photos and a row without are nowhere near the same height.
  useEffect(() => {
    if (!settling) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const boxes: HTMLElement[] = [];
    const leaving = [...document.querySelectorAll<HTMLElement>('[data-pending-row="remove"], [data-pending-leaving]')].flatMap((row) => {
      // The box that holds the row's place in its list, when that is not the
      // row itself: its border and its gap have to close up with it.
      const el = row.closest<HTMLElement>("[data-pending-box]") ?? row;
      if (typeof el.animate !== "function") return [];
      // Nothing moves under reduced motion: the row only fades, and its room
      // closes when the saved trip replaces the preview.
      if (calm) return [el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 200, fill: "forwards" })];
      const { height, marginTop, marginBottom, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth, opacity } =
        getComputedStyle(el);
      // A list that spaces its rows with a gap keeps the gap of a row with no
      // height: the row takes it back out of its own margin.
      const gap = el.parentElement ? parseFloat(getComputedStyle(el.parentElement).rowGap) || 0 : 0;
      el.style.overflow = "hidden";
      boxes.push(el);
      return [
        el.animate(
          [
            { height, marginTop, marginBottom, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth, opacity },
            {
              height: "0px",
              marginTop: "0px",
              marginBottom: `${-gap}px`,
              paddingTop: "0px",
              paddingBottom: "0px",
              borderTopWidth: "0px",
              borderBottomWidth: "0px",
              opacity: 0,
            },
          ],
          { duration: 520, delay: 180, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" }
        ),
      ];
    });
    return () => {
      leaving.forEach((a) => a.cancel());
      boxes.forEach((el) => el.style.removeProperty("overflow"));
    };
  }, [settling]);
  const tripId = preview?.tripId;
  const isNew = preview?.isNew ?? false;
  // Before the paint: one frame at full height is the shove this removes.
  useLayoutEffect(() => {
    if (!proposalId || !tripId) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // What the proposal adds opens its own room, as what it removes closes it:
    // a row landing at full height shoved everything under it down in a frame.
    const boxes: HTMLElement[] = [];
    const opening = calm
      ? []
      : [...document.querySelectorAll<HTMLElement>('[data-pending-row="add"]')].flatMap((row, index) => {
          const el = row.closest<HTMLElement>("[data-pending-box]") ?? row;
          if (typeof el.animate !== "function") return [];
          // Measured with its badge at full size: the badge opens a line of
          // its own, and a row measured before it grew snapped by that line.
          const badges = [...el.querySelectorAll<HTMLElement>(".assistant-badge-in")];
          badges.forEach((badge) => (badge.style.animation = "none"));
          const { height, paddingTop, paddingBottom } = getComputedStyle(el);
          badges.forEach((badge) => badge.style.removeProperty("animation"));
          el.style.overflow = "hidden";
          boxes.push(el);
          const grow = el.animate(
            [{ height: "0px", paddingTop: "0px", paddingBottom: "0px" }, { height, paddingTop, paddingBottom }],
            // One after another, on the beat their marks rise on: a trip
            // made from nothing fills in down the page instead of all at once.
            { duration: 360, delay: Math.min(index, 12) * 70, fill: "backwards", easing: "cubic-bezier(0.2, 0, 0, 1)" }
          );
          grow.onfinish = () => el.style.removeProperty("overflow");
          return [grow];
        });
    // A trip made from nothing is marked from its banner down: the page goes
    // to its plans, which is where it is being filled in.
    const first = (isNew && document.querySelector('[data-pending-row="add"]')) || document.querySelector("[data-pending]");
    first?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    return () => {
      opening.forEach((a) => a.cancel());
      boxes.forEach((el) => el.style.removeProperty("overflow"));
    };
  }, [proposalId, tripId, isNew]);
  return <MarksContext.Provider value={preview}>{children}</MarksContext.Provider>;
}

export function usePendingTrip(): TripPreview | null {
  return useContext(MarksContext);
}

/**
 * React keys that survive the hand-over. A row the proposal adds is previewed
 * under an id that never exists; saved, it has another. Keyed by id alone the
 * row is thrown away and built again in the frame the preview lets go — its
 * pictures reload, its marks cannot fade. Each saved row that was not in the
 * preview takes the key of the previewed row it is, matched by `sign`.
 *
 * `rowsOf` and `sign` must be stable (module-level) functions.
 */
export function useSettledKeys<T extends { id: string }>(
  rows: T[],
  rowsOf: (trip: TripWithRelations) => T[],
  sign: (row: T) => string
): (id: string) => string {
  const preview = useContext(MarksContext);
  const [handed, setHanded] = useState<TripPreview | null>(null);
  if (preview && preview !== handed) setHanded(preview);
  const alias = useMemo(() => {
    const keys = new Map<string, string>();
    if (preview || !handed?.trip) return keys;
    const previewed = rowsOf(handed.trip);
    const waiting = previewed.filter((row) => handed.marks[row.id] === "add");
    if (waiting.length === 0) return keys;
    const known = new Set(previewed.map((row) => row.id));
    for (const row of rows) {
      if (known.has(row.id)) continue;
      const at = waiting.findIndex((w) => sign(w) === sign(row));
      if (at >= 0) keys.set(row.id, waiting.splice(at, 1)[0].id);
    }
    return keys;
  }, [preview, handed, rows, rowsOf, sign]);
  return (id) => alias.get(id) ?? id;
}

export type PendingRow = {
  mark: TravelMark;
  fields: string[];
  before?: TripItemWithStops;
};

/** What the proposal does to one row, if anything. */
export function usePendingMark(id: string): PendingRow | null {
  const preview = useContext(MarksContext);
  const mark = preview?.marks[id];
  if (!preview || !mark) return null;
  return { mark, fields: preview.fields[id] ?? [], before: preview.itemsBefore[id] };
}

/**
 * The pending look, one per kind of change: blue for what is coming or
 * changing, red for what is going. Each rises in, staggered by its place in
 * the list, while its outline is drawn round it once from the left edge — so
 * the proposal is seen arriving on the page — and then it holds still,
 * because it is waiting, not working. The fill is barely there: the outline
 * says which rows, and the row stays as readable as its neighbours.
 */
export function pendingRowClass(mark: TravelMark | undefined): string {
  if (!mark) return "";
  return cn(
    // A card of its own, with air around it: flush against the next one, two
    // changes read as one box with a line through it. And without the row's
    // hairline, which ran across the top of the outline and nicked its corners.
    // The outline itself is drawn by `assistant-pending-in`, in `--sheen`.
    "assistant-pending-in my-1 rounded-lg before:hidden",
    mark === "remove"
      ? "bg-destructive/4 [--sheen:var(--destructive)] dark:bg-destructive/8"
      : "bg-primary/3 dark:bg-primary/6"
  );
}

/**
 * Each row's entrance a beat after the one above it. Not once applied: every
 * mark has to be done settling when the preview lets go, and a row that
 * started late was cut off mid-way and jumped the rest.
 */
export function pendingDelay(index: number, settling = false): { animationDelay: string } | undefined {
  return settling ? undefined : { animationDelay: `${Math.min(index, 12) * 70}ms` };
}

const LABEL: Record<TravelMark, string> = { add: "New", change: "Changes", remove: "Removing" };
const SETTLED: Record<TravelMark, string> = { add: "Added", change: "Updated", remove: "Removed" };

export function PendingBadge({
  mark,
  label,
  className,
}: {
  mark: TravelMark;
  /** In place of New / Changes / Removing, where the badge alone would not say what. */
  label?: string;
  className?: string;
}) {
  const settling = useContext(ProposalContext)?.settling ?? false;
  // Applied: what was waiting says it is done, then bows out with the outline.
  if (settling && mark !== "remove") {
    return (
      <Badge data-pending={mark} variant="success" className={cn("assistant-settled gap-1 text-2xs", className)}>
        <Check aria-hidden className="size-3" />
        {label ?? SETTLED[mark]}
      </Badge>
    );
  }
  return (
    <Badge
      data-pending={mark}
      variant={mark === "remove" ? "destructive" : "info"}
      className={cn("assistant-badge-in gap-1 text-2xs", className)}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          mark === "remove" ? "bg-destructive" : "bg-primary"
        )}
      />
      {label ?? (settling ? SETTLED : LABEL)[mark]}
    </Badge>
  );
}

const TIMESTAMPS = ["createdAt", "updatedAt", "expiresAt", "revokedAt"] as const;

function revive<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>;
  for (const key of TIMESTAMPS) {
    if (typeof out[key] === "string") out[key] = new Date(out[key] as string);
  }
  return out as T;
}

/** A previewed trip arrives as JSON; the page's components expect its dates as dates. */
export function reviveTrip(trip: TripWithRelations): TripWithRelations {
  return {
    ...revive(trip),
    items: trip.items.map((i) => ({ ...revive(i), photos: i.photos.map(revive) })),
    photos: trip.photos.map(revive),
    shares: trip.shares.map(revive),
    contributions: trip.contributions.map(revive),
  };
}
