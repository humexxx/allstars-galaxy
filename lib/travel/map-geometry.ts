import { geoEqualEarth, geoPath, type GeoPermissibleObjects } from "d3-geo";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

import { MAP_HEIGHT, MAP_WIDTH } from "./map-size";

export { MAP_HEIGHT, MAP_WIDTH };

export type MapShape = {
  id: string;
  name: string;
  d: string;
  /** [x0, y0, x1, y1] of what a zoom should frame: the mainland, not every far island. */
  frame: [number, number, number, number];
  /** Where a tooltip opened from the keyboard points. */
  centre: [number, number];
  hasRegions: boolean;
};

type Props = { name?: string; regions?: number };

// Antarctica is nobody's trip here and takes a fifth of the height.
const projection = geoEqualEarth().fitExtent(
  [
    [4, 4],
    [MAP_WIDTH - 4, MAP_HEIGHT - 4],
  ],
  // The widest and tallest points of the world shown, 58°S to 84°N.
  { type: "MultiPoint", coordinates: [[-180, 0], [180, 0], [0, 84], [0, -58]] }
);
const path = geoPath(projection);

function polygonsOf(geometry: Geometry): Polygon[] {
  if (geometry.type === "Polygon") return [geometry];
  if (geometry.type === "MultiPolygon") {
    return (geometry as MultiPolygon).coordinates.map((coordinates) => ({ type: "Polygon", coordinates }));
  }
  return [];
}

function shapeOf(f: Feature<Geometry, Props>): MapShape | null {
  const d = path(f as GeoPermissibleObjects);
  if (!d || !f.geometry) return null;
  // The largest piece: the contiguous states, not Alaska; France, not Guiana.
  let main: GeoPermissibleObjects = f as GeoPermissibleObjects;
  let largest = 0;
  for (const polygon of polygonsOf(f.geometry)) {
    const area = path.area(polygon);
    if (area > largest) [main, largest] = [polygon, area];
  }
  const [[x0, y0], [x1, y1]] = path.bounds(main);
  const [cx, cy] = path.centroid(main);
  return {
    id: String(f.id ?? ""),
    name: f.properties?.name ?? "",
    d,
    frame: [x0, y0, x1, y1],
    centre: [cx, cy],
    hasRegions: f.properties?.regions === 1,
  };
}

/** A TopoJSON file's one layer as drawable shapes, on the world's own projection. */
export function shapesOf(topology: Topology): MapShape[] {
  const [layer] = Object.values(topology.objects) as GeometryCollection<Props>[];
  const collection = feature(topology, layer) as FeatureCollection<Geometry, Props>;
  return collection.features.flatMap((f) => shapeOf(f) ?? []).filter((shape) => shape.id !== "AQ");
}

export type MapView = { x: number; y: number; k: number };

export const WORLD_VIEW: MapView = { x: 0, y: 0, k: 1 };

const MAX_ZOOM = 60;

/** Keeps the map over its whole frame: never smaller than it, never dragged off it. */
export function clampView({ x, y, k }: MapView): MapView {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, k));
  return {
    k: zoom,
    x: Math.min(0, Math.max(MAP_WIDTH * (1 - zoom), x)),
    y: Math.min(0, Math.max(MAP_HEIGHT * (1 - zoom), y)),
  };
}

/** A view zoomed by `factor`, what is at the middle of the frame staying there. */
export function zoomView(view: MapView, factor: number): MapView {
  const k = Math.min(MAX_ZOOM, Math.max(1, view.k * factor));
  const scale = k / view.k;
  return clampView({
    k,
    x: MAP_WIDTH / 2 - (MAP_WIDTH / 2 - view.x) * scale,
    y: MAP_HEIGHT / 2 - (MAP_HEIGHT / 2 - view.y) * scale,
  });
}

export const canZoomIn = (view: MapView): boolean => view.k < MAX_ZOOM - 1e-6;
export const canZoomOut = (view: MapView): boolean => view.k > 1 + 1e-6;

/** The transform that fills the map with a frame, a margin around it. */
export function viewOf(frames: Array<MapShape["frame"]>, margin = 0.12): MapView {
  if (frames.length === 0) return WORLD_VIEW;
  const x0 = Math.min(...frames.map((f) => f[0]));
  const y0 = Math.min(...frames.map((f) => f[1]));
  const x1 = Math.max(...frames.map((f) => f[2]));
  const y1 = Math.max(...frames.map((f) => f[3]));
  const k = Math.min(MAX_ZOOM, (1 - margin * 2) / Math.max((x1 - x0) / MAP_WIDTH, (y1 - y0) / MAP_HEIGHT, 1e-6));
  return { k, x: MAP_WIDTH / 2 - (k * (x0 + x1)) / 2, y: MAP_HEIGHT / 2 - (k * (y0 + y1)) / 2 };
}

/**
 * What a country's zoom frames once its regions are known: its mainland, and
 * any region beyond it that a trip touches — Hawaii is on screen when Hawaii
 * was visited, and off it otherwise.
 */
export function countryView(country: MapShape, regions: MapShape[], touched: ReadonlySet<string>): MapView {
  return viewOf([country.frame, ...regions.filter((r) => touched.has(r.id)).map((r) => r.frame)]);
}
