import { STAGGER_MS, SWEEP_MS } from "@/components/finance/dashboard-motion";
import type { AreaState } from "@/lib/travel/map";
import { MAP_WIDTH } from "@/lib/travel/map-size";
import { formatDayRange } from "@/lib/utils/date";

export const STATE_LABEL = { visited: "Visited", upcoming: "Upcoming" } as const satisfies Record<NonNullable<AreaState>, string>;
/** The two series of the map, in the palette's own order. */
export const STATE_FILL = { visited: "fill-chart-1", upcoming: "fill-chart-2" } as const;
export const STATE_DOT = { visited: "bg-chart-1", upcoming: "bg-chart-2" } as const;

export const MAP_STATES = ["visited", "upcoming"] as const;

/** How long the colour takes to cross the world from west to east. */
const WORLD_CROSSING_MS = 300;

/**
 * When a country's colour starts to change, in ms: on the charts' clock, the
 * visited series first and the upcoming one a beat after, each crossing the
 * world from west to east so it fills like a sweep rather than all at once.
 */
export function fillDelay(state: AreaState | undefined, x: number): number {
  const across = Math.min(1, Math.max(0, x / MAP_WIDTH));
  return (state === "upcoming" ? STAGGER_MS : 0) + Math.round(across * WORLD_CROSSING_MS);
}

/** A country's fill moves on the charts' sweep; the hover and focus dimming answers at once. */
export function fillTransition(state: AreaState | undefined, x: number): React.CSSProperties {
  return {
    transitionDuration: `${SWEEP_MS}ms, 300ms`,
    transitionDelay: `${fillDelay(state, x)}ms, 0ms`,
  };
}

export function tripCount(n: number): string {
  return n === 1 ? "1 trip" : `${n} trips`;
}

/** "2 trips", "1 trip · 1 visit", "3 visits": what an area holds, the empty half left out. */
export function areaCount(trips: number, visits = 0): string {
  const logged = visits === 1 ? "1 visit" : `${visits} visits`;
  if (visits === 0) return tripCount(trips);
  return trips === 0 ? logged : `${tripCount(trips)} · ${logged}`;
}

/** When a logged visit was, as far as it was said: "Mar 4 – 9, 2019", or nothing. */
export function visitWhen(visit: { startedOn: string | null; endedOn: string | null }): string | null {
  return visit.startedOn ? formatDayRange(visit.startedOn, visit.endedOn) : null;
}

export function tripPath(id: string): string {
  return `/portal/entertainment/travel-planner/${id}`;
}
