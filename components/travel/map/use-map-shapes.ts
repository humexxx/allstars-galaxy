import { useEffect, useState } from "react";
import type { Topology } from "topojson-specification";

import { shapesOf, type MapShape } from "@/lib/travel/map-geometry";

const files = new Map<string, Promise<MapShape[]>>();

export const WORLD_SHAPES = "/geo/world.json";

export function regionShapes(country: string): string {
  return `/geo/admin1/${country}.json`;
}

/** A shapes file, fetched and projected once a page; a failure is forgotten so the next ask tries again. */
export function loadShapes(url: string): Promise<MapShape[]> {
  let shapes = files.get(url);
  if (!shapes) {
    shapes = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json() as Promise<Topology>;
      })
      .then(shapesOf);
    shapes.catch(() => files.delete(url));
    files.set(url, shapes);
  }
  return shapes;
}

export type Shapes = { url: string; shapes: MapShape[] | null; failed: boolean };

/**
 * The shapes of `url`, null while they load or when there is nothing to load.
 * The answer carries its url, so a country's regions are never drawn over the
 * country opened after it.
 */
export function useMapShapes(url: string | null): { shapes: MapShape[] | null; failed: boolean } {
  const [state, setState] = useState<Shapes | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    loadShapes(url).then(
      (shapes) => live && setState({ url, shapes, failed: false }),
      () => live && setState({ url, shapes: null, failed: true })
    );
    return () => {
      live = false;
    };
  }, [url]);
  return state && state.url === url ? { shapes: state.shapes, failed: state.failed } : { shapes: null, failed: false };
}
