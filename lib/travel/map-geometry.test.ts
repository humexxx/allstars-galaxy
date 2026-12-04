import type { Topology } from "topojson-specification";
import { describe, expect, it } from "vitest";

import {
  canZoomIn,
  canZoomOut,
  clampView,
  countryView,
  MAP_HEIGHT,
  MAP_WIDTH,
  shapesOf,
  viewOf,
  WORLD_VIEW,
  zoomView,
  type MapShape,
} from "./map-geometry";

/** A square of `size` degrees with its south-west corner at [lon, lat], as a closed ring. */
const square = (lon: number, lat: number, size: number): number[][] => [
  [lon, lat],
  [lon, lat + size],
  [lon + size, lat + size],
  [lon + size, lat],
  [lon, lat],
];

// Unquantised, no shared arcs: one arc a ring.
const topology = {
  type: "Topology",
  arcs: [square(0, 0, 10), square(60, 40, 2), square(20, 20, 5), square(0, -85, 5)],
  objects: {
    countries: {
      type: "GeometryCollection",
      geometries: [
        { type: "MultiPolygon", id: "AA", arcs: [[[0]], [[1]]], properties: { name: "Aland", regions: 1 } },
        { type: "Polygon", id: "BB", arcs: [[2]], properties: { name: "Bland" } },
        { type: "Polygon", id: "AQ", arcs: [[3]], properties: { name: "Antarctica" } },
      ],
    },
  },
} as unknown as Topology;

describe("shapesOf", () => {
  const shapes = shapesOf(topology);
  const [aland, bland] = shapes;

  it("draws each country but Antarctica, with its name and whether it has regions", () => {
    expect(shapes.map((s) => s.id)).toEqual(["AA", "BB"]);
    expect(aland).toMatchObject({ name: "Aland", hasRegions: true });
    expect(bland.hasRegions).toBe(false);
    expect(aland.d).toMatch(/^M/);
  });

  it("frames a country by its largest piece, not by a far island", () => {
    const [x0, y0, x1, y1] = aland.frame;
    // The island lies 60° east: a frame holding it would be several times as wide as it is tall.
    expect((x1 - x0) / (y1 - y0)).toBeLessThan(1.5);
    expect(aland.centre[0]).toBeGreaterThan(x0);
    expect(aland.centre[0]).toBeLessThan(x1);
  });

  it("lays the world out inside the drawing box", () => {
    for (const shape of shapes) {
      expect(shape.frame[0]).toBeGreaterThanOrEqual(0);
      expect(shape.frame[2]).toBeLessThanOrEqual(MAP_WIDTH);
      expect(shape.frame[3]).toBeLessThanOrEqual(MAP_HEIGHT);
    }
  });
});

describe("viewOf", () => {
  const frame: MapShape["frame"] = [100, 100, 300, 150];

  it("centres the frame and leaves a margin around it", () => {
    const view = viewOf([frame], 0.1);
    // The frame is wider than the box is, relative to each: its width decides the zoom.
    expect(view.k).toBeCloseTo((0.8 * MAP_WIDTH) / 200);
    expect(200 * view.k + view.x).toBeCloseTo(MAP_WIDTH / 2);
    expect(125 * view.k + view.y).toBeCloseTo(MAP_HEIGHT / 2);
  });

  it("holds every frame it is given, stops zooming at a point, and is the world for none", () => {
    const both = viewOf([frame, [600, 300, 700, 400]], 0);
    expect(100 * both.k + both.x).toBeGreaterThanOrEqual(0);
    expect(700 * both.k + both.x).toBeLessThanOrEqual(MAP_WIDTH + 1e-6);
    expect(viewOf([[10, 10, 10.001, 10.001]]).k).toBe(60);
    expect(viewOf([])).toEqual(WORLD_VIEW);
  });
});

describe("countryView", () => {
  const shape = (id: string, frame: MapShape["frame"]): MapShape => ({ id, name: id, d: "M0,0", frame, centre: [0, 0], hasRegions: false });
  const country = shape("US", [200, 150, 300, 200]);
  const regions = [shape("US-FL", [280, 190, 290, 200]), shape("US-HI", [50, 220, 60, 225])];

  it("frames the mainland alone while no trip touches a far region", () => {
    expect(countryView(country, regions, new Set(["US-FL"]))).toEqual(viewOf([country.frame]));
  });

  it("widens to a far region once a trip touches it", () => {
    const view = countryView(country, regions, new Set(["US-HI"]));
    expect(view.k).toBeLessThan(viewOf([country.frame]).k);
    expect(50 * view.k + view.x).toBeGreaterThanOrEqual(0);
  });
});

describe("zooming by hand", () => {
  it("keeps the middle of the frame where it is", () => {
    const view = zoomView(WORLD_VIEW, 2);
    expect(view.k).toBe(2);
    // The world's centre, scaled and moved, is still the frame's centre.
    expect((MAP_WIDTH / 2) * view.k + view.x).toBeCloseTo(MAP_WIDTH / 2);
    expect((MAP_HEIGHT / 2) * view.k + view.y).toBeCloseTo(MAP_HEIGHT / 2);
  });

  it("never goes smaller than the world, and comes back to it exactly", () => {
    expect(zoomView(WORLD_VIEW, 0.5)).toEqual(WORLD_VIEW);
    expect(zoomView(zoomView(WORLD_VIEW, 1.6), 1 / 1.6).k).toBeCloseTo(1);
    expect(canZoomOut(WORLD_VIEW)).toBe(false);
    expect(canZoomIn(WORLD_VIEW)).toBe(true);
    expect(canZoomIn(zoomView(WORLD_VIEW, 1000))).toBe(false);
  });

  it("does not let a drag pull the map off its frame", () => {
    expect(clampView({ k: 2, x: 500, y: 500 })).toEqual({ k: 2, x: 0, y: 0 });
    expect(clampView({ k: 2, x: -99999, y: -99999 })).toEqual({ k: 2, x: -MAP_WIDTH, y: -MAP_HEIGHT });
  });
});
