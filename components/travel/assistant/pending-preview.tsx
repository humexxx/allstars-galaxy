"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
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
export const SETTLE_MS = 1600;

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
    const leaving = [...document.querySelectorAll<HTMLElement>('[data-pending-row="remove"]')].flatMap((el) => {
      if (typeof el.animate !== "function") return [];
      const { height, marginTop, marginBottom, paddingTop, paddingBottom, opacity } = getComputedStyle(el);
      el.style.overflow = "hidden";
      return [
        el.animate(
          [
            { height, marginTop, marginBottom, paddingTop, paddingBottom, opacity },
            { height: "0px", marginTop: "0px", marginBottom: "0px", paddingTop: "0px", paddingBottom: "0px", opacity: 0 },
          ],
          { duration: 520, delay: 180, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" }
        ),
      ];
    });
    return () => leaving.forEach((a) => a.cancel());
  }, [settling]);
  const tripId = preview?.tripId;
  useEffect(() => {
    if (!proposalId || !tripId) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector("[data-pending]")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  }, [proposalId, tripId]);
  return <MarksContext.Provider value={preview}>{children}</MarksContext.Provider>;
}

export function usePendingTrip(): TripPreview | null {
  return useContext(MarksContext);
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
 * changing, red for what is going. Each rises in with one pass of light,
 * staggered by its place in the list, so the proposal is seen arriving on the
 * page — and then it holds still, because it is waiting, not working.
 */
export function pendingRowClass(mark: TravelMark | undefined): string {
  if (!mark) return "";
  return cn(
    // A card of its own, with air around it: flush against the next one, two
    // changes read as one box with a line through it. And without the row's
    // hairline, which ran across the top of the outline and nicked its corners.
    "assistant-pending-in my-1 rounded-lg ring-1 ring-inset before:hidden",
    mark === "remove"
      ? "bg-destructive/5 ring-destructive/40 [--sheen:var(--destructive)] dark:bg-destructive/10"
      : "bg-primary/5 ring-primary/40 dark:bg-primary/10"
  );
}

/** Each row's entrance a beat after the one above it. */
export function pendingDelay(index: number): { animationDelay: string } {
  return { animationDelay: `${Math.min(index, 12) * 70}ms` };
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
      className={cn("gap-1 text-2xs", className)}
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
