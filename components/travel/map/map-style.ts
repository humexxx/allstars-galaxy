import type { AreaState } from "@/lib/travel/map";

export const STATE_LABEL = { visited: "Visited", upcoming: "Upcoming" } as const satisfies Record<NonNullable<AreaState>, string>;
/** The two series of the map, in the palette's own order. */
export const STATE_FILL = { visited: "fill-chart-1", upcoming: "fill-chart-2" } as const;
export const STATE_DOT = { visited: "bg-chart-1", upcoming: "bg-chart-2" } as const;

export const MAP_STATES = ["visited", "upcoming"] as const;

export function tripCount(n: number): string {
  return n === 1 ? "1 trip" : `${n} trips`;
}

export function tripPath(id: string): string {
  return `/portal/entertainment/travel-planner/${id}`;
}
