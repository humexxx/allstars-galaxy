"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { MAP_HEIGHT, MAP_WIDTH } from "@/lib/travel/map-size";

import type { PendingVisit } from "../assistant/pending-preview";

import type { TravelMap } from "@/types/travel";

import type { TravelMapState } from "./use-travel-map";

/** The map's own shape while it loads: the same box, so nothing jumps when it arrives. */
function MapSkeleton(): React.ReactElement {
  return (
    <div role="status" aria-label="Loading the map">
      <Skeleton className="w-full rounded-xl" style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }} />
    </div>
  );
}

// The projection and the TopoJSON reader are only worth their weight to somebody who opens the map.
const TripsMap = dynamic(() => import("./trips-map").then((m) => m.TripsMap), { ssr: false, loading: MapSkeleton });

/** Before the trips are placed: the world as it is, with nothing coloured yet. */
const NOTHING_PLACED: TravelMap = { trips: {}, countries: {}, regions: {}, unplaced: [] };

export function TravelMapView({
  state,
  onChanged,
  proposed,
  settling,
}: {
  state: TravelMapState;
  /** Places the assistant proposes to log or remove, not saved yet. */
  proposed?: PendingVisit[];
  /** That proposal was applied a moment ago. */
  settling?: boolean;
  /** A visit was removed: the map is out of date. */
  onChanged?: () => void;
}): React.ReactElement {
  if (state.status === "error") {
    return (
      <Text variant="small" role="alert">
        {state.error}
      </Text>
    );
  }
  // The world is drawn at once and the trips colour it in when they arrive:
  // placing them is the slow part, and a grey block said nothing meanwhile.
  return state.status === "ready" ? (
    <TripsMap map={state.map} onChanged={onChanged} proposed={proposed} settling={settling} />
  ) : (
    <TripsMap map={NOTHING_PLACED} loading />
  );
}
