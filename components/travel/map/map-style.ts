import type { AreaState } from "@/lib/travel/map";
import { formatDayRange } from "@/lib/utils/date";

export const STATE_LABEL = { visited: "Visited", upcoming: "Upcoming" } as const satisfies Record<NonNullable<AreaState>, string>;
/** The two series of the map, in the palette's own order. */
export const STATE_FILL = { visited: "fill-chart-1", upcoming: "fill-chart-2" } as const;
export const STATE_DOT = { visited: "bg-chart-1", upcoming: "bg-chart-2" } as const;

export const MAP_STATES = ["visited", "upcoming"] as const;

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
