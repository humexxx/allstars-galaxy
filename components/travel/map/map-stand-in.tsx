import { Skeleton } from "@/components/ui/skeleton";
import { Mono } from "@/components/ui/typography";
import { MAP_HEIGHT, MAP_WIDTH } from "@/lib/travel/map-size";
import { cn } from "@/lib/utils";

import { MAP_STATES, STATE_DOT, STATE_LABEL } from "./map-style";
import { WORLD_SILHOUETTE } from "./world-silhouette";

const LAND = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" preserveAspectRatio="none"><path d="${WORLD_SILHOUETTE}"/></svg>`
)}")`;

const LAND_MASK: React.CSSProperties = {
  maskImage: LAND,
  WebkitMaskImage: LAND,
  maskSize: "100% 100%",
  WebkitMaskSize: "100% 100%",
  maskRepeat: "no-repeat",
  WebkitMaskRepeat: "no-repeat",
};

/**
 * The world's land in the empty countries' grey, under the skeleton wave:
 * the map while it loads, in its own shape, from the first paint (before the
 * map's code) until its shapes are drawn over it.
 */
export function WorldStandIn({ className }: { className?: string }): React.ReactElement {
  return (
    <div aria-hidden data-skeleton-wave className={cn("pointer-events-none absolute inset-0", className)}>
      <Skeleton className="size-full rounded-none bg-muted-foreground/15" style={LAND_MASK} />
    </div>
  );
}

/**
 * The map's key. Over the map's corner from `sm` up; below it, a row under
 * the map, where a phone's map is under 200px tall and the inset pill hid
 * South America.
 */
export function MapLegend({
  counts,
  proposed,
}: {
  /** How many countries are in each state; left out while nothing is placed. */
  counts?: Record<(typeof MAP_STATES)[number], number> | null;
  /** A proposal is on the map: waiting, or applied a moment ago. */
  proposed?: "proposed" | "added" | null;
}): React.ReactElement {
  return (
    <ul className="pointer-events-none flex items-center gap-4 px-3 pt-1 pb-2.5 text-xs sm:absolute sm:bottom-3 sm:left-3 sm:rounded-md sm:bg-card/80 sm:px-2 sm:py-1 sm:backdrop-blur-sm">
      {MAP_STATES.map((state) => (
        <li key={state} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-sm", STATE_DOT[state])} />
          {STATE_LABEL[state]}
          {counts && <Mono className="text-xs text-muted-foreground">{counts[state]}</Mono>}
        </li>
      ))}
      {proposed && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-success" />
          {proposed === "added" ? "Added" : "Proposed"}
        </li>
      )}
    </ul>
  );
}

/** The map before its code has loaded: the same card, land and key the map draws. */
export function MapSkeleton(): React.ReactElement {
  return (
    <div
      role="status"
      aria-label="Loading the map"
      className="relative overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <div className="relative w-full" style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}>
        <WorldStandIn />
      </div>
      <MapLegend />
    </div>
  );
}
