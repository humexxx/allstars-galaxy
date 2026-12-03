"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TripItemWithStops, TripWithRelations } from "@/types/travel";
import type { TravelMark, TripPreview } from "@/types/travel-assistant";

/**
 * A proposal the user has not decided on yet, drawn on the pages themselves.
 *
 * The assistant (in the Travel Planner's layout) provides it; the trip page
 * reads it and renders the trip as the proposal would leave it, with each
 * pending row lit up. Applying or discarding from the page goes back through
 * the same handlers the chat uses.
 */
export type PendingProposal = {
  id: string;
  summary: string;
  previews: TripPreview[];
  /** How many rows it touches, for the review bar. */
  count: number;
  applying: boolean;
  apply: () => void;
  discard: () => void;
};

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
  const proposalId = useContext(ProposalContext)?.id;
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
      {label ?? LABEL[mark]}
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
