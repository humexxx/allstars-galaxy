import { useEffect, useState } from "react";

import { getTravelMapAction } from "@/app/actions/travel";
import type { TravelMap } from "@/types/travel";

export type TravelMapState =
  | { status: "idle" | "loading" }
  | { status: "ready"; map: TravelMap }
  | { status: "error"; error: string };

type Settled = Extract<TravelMapState, { status: "ready" | "error" }>;

const FAILED = "The map could not be loaded. Reload the page to try again.";

/**
 * The trips placed on the world, asked for once `wanted` first turns true and
 * kept from then on: placing them means reading every trip's itinerary against
 * 80,000 names, which the list and the calendar have no use for. A new
 * `version` asks again — something on it changed — and the map on screen stays
 * until the new one arrives.
 */
export function useTravelMap(wanted: boolean, version: number | string = 0): TravelMapState {
  const [settled, setSettled] = useState<Settled | null>(null);
  const [asked, setAsked] = useState(false);
  if (wanted && !asked) setAsked(true);

  useEffect(() => {
    if (!asked) return;
    let live = true;
    getTravelMapAction().then(
      (result) => {
        if (!live) return;
        setSettled(result.success ? { status: "ready", map: result.data } : { status: "error", error: result.error || FAILED });
      },
      () => live && setSettled({ status: "error", error: FAILED })
    );
    return () => {
      live = false;
    };
  }, [asked, version]);

  return settled ?? { status: asked ? "loading" : "idle" };
}
