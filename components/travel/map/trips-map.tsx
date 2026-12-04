"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Minus, Plus, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Mono, Text } from "@/components/ui/typography";
import { countryFlag } from "@/lib/travel/airports";
import { areaState } from "@/lib/travel/map";
import {
  canZoomIn,
  canZoomOut,
  clampView,
  countryView,
  MAP_HEIGHT,
  MAP_WIDTH,
  viewOf,
  WORLD_VIEW,
  zoomView,
  type MapShape,
  type MapView,
} from "@/lib/travel/map-geometry";
import { cn } from "@/lib/utils";
import type { TravelMap, TravelMapArea } from "@/types/travel";

import { AreaSummary } from "./area-summary";
import { CountryLayer, RegionLayer, type AreaInfo, type AreaKind } from "./map-layers";
import { CountryPanel, WorldPanel } from "./map-panels";
import { MAP_STATES, STATE_DOT, STATE_LABEL } from "./map-style";
import { regionShapes, useMapShapes, WORLD_SHAPES } from "./use-map-shapes";

type Hover = { kind: AreaKind; id: string; x: number; y: number };

/** One press of a zoom button. */
const ZOOM_STEP = 1.6;
/** How far a press may travel and still be a click on a country. */
const DRAG_SLOP = 5;

type Drag = { pointer: number; x: number; y: number; from: MapView; moved: boolean };

function infoOf(areas: Record<string, TravelMapArea>, map: TravelMap): Record<string, AreaInfo> {
  const info: Record<string, AreaInfo> = {};
  for (const [id, area] of Object.entries(areas)) {
    const visits = area.visitIds?.length ?? 0;
    const state = areaState(
      area.tripIds.map((trip) => map.trips[trip].state),
      visits
    );
    if (state) info[id] = { state, trips: area.tripIds.length, visits };
  }
  return info;
}

/**
 * The trips on a map of the world: a country filled once a trip there has
 * begun, in a second colour while it is only planned. Resting on one tells its
 * trips; opening one zooms to it and splits it into its states or provinces,
 * filled the same way.
 */
export function TripsMap({
  map,
  onChanged = () => undefined,
}: {
  map: TravelMap;
  /** A logged visit was removed here. */
  onChanged?: () => void;
}): React.ReactElement {
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const world = useMapShapes(WORLD_SHAPES);
  const country = focus ? (world.shapes?.find((shape) => shape.id === focus) ?? null) : null;
  const regions = useMapShapes(country?.hasRegions ? regionShapes(country.id) : null).shapes;

  const countries = useMemo(() => infoOf(map.countries, map), [map]);
  const regionAreas = useMemo(() => infoOf(map.regions, map), [map]);

  const view = useMemo(() => {
    if (!country) return WORLD_VIEW;
    if (!regions) return viewOf([country.frame]);
    return countryView(country, regions, new Set(Object.keys(regionAreas)));
  }, [country, regions, regionAreas]);
  // Where the reader took the map by hand, good only for the view it started
  // from: opening or leaving a country frames that country again.
  const [manual, setManual] = useState<{ base: MapView; view: MapView } | null>(null);
  const shown = manual && manual.base === view ? manual.view : view;
  const moved = shown !== view;
  const [dragging, setDragging] = useState(false);
  const drag = useRef<Drag | null>(null);
  /** A drag ends in a click on whatever is under the pointer; that one is not a choice. */
  const swallowClick = useRef(false);
  const svg = useRef<SVGSVGElement>(null);

  // Read by the layers' handlers, which must stay the same functions between renders.
  const viewRef = useRef(shown);
  const baseRef = useRef(view);
  useEffect(() => {
    viewRef.current = shown;
    baseRef.current = view;
  }, [shown, view]);

  const zoom = useCallback((factor: number): void => {
    setHover(null);
    setManual({ base: baseRef.current, view: zoomView(viewRef.current, factor) });
  }, []);

  // A pinch on a trackpad arrives as a wheel with Ctrl held. Plain scrolling is
  // left to the page: a map that eats the wheel traps the reader on it.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * 0.01));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const onPointerDown = (event: React.PointerEvent): void => {
    if (event.button !== 0 || shown.k <= 1) return;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, from: shown, moved: false };
  };
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const held = drag.current;
    const rect = box.current?.getBoundingClientRect();
    if (!held || held.pointer !== event.pointerId || !rect) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (!held.moved) {
      if (Math.hypot(dx, dy) < DRAG_SLOP) return;
      held.moved = true;
      setDragging(true);
      setHover(null);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    setManual({
      base: view,
      view: clampView({
        k: held.from.k,
        x: held.from.x + (dx / rect.width) * MAP_WIDTH,
        y: held.from.y + (dy / rect.height) * MAP_HEIGHT,
      }),
    });
  };
  const onPointerEnd = (): void => {
    if (drag.current?.moved) swallowClick.current = true;
    drag.current = null;
    setDragging(false);
  };

  useEffect(() => {
    if (!focus) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setFocus(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  const open = useCallback((id: string): void => {
    setHover(null);
    setFocus(id);
  }, []);

  const rest = useCallback((kind: AreaKind, id: string, event: React.PointerEvent): void => {
    // A finger opens what it touches; there is nothing for it to rest on.
    const rect = event.pointerType === "touch" ? null : box.current?.getBoundingClientRect();
    if (!rect) return;
    setHover({
      kind,
      id,
      x: ((event.clientX - rect.left) / rect.width) * MAP_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT,
    });
  }, []);

  const focusShape = useCallback((kind: AreaKind, shape: MapShape | null): void => {
    const { x, y, k } = viewRef.current;
    setHover(shape && { kind, id: shape.id, x: shape.centre[0] * k + x, y: shape.centre[1] * k + y });
  }, []);

  const hovered =
    hover &&
    (hover.kind === "country"
      ? { shape: world.shapes?.find((s) => s.id === hover.id), area: map.countries[hover.id], info: countries[hover.id] }
      : { shape: regions?.find((s) => s.id === hover.id), area: map.regions[hover.id], info: regionAreas[hover.id] });

  return (
    <div className="flex flex-col gap-6">
      <div ref={box} className="relative overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <svg
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          role="group"
          aria-label={country ? `Map of ${country.name}` : "Map of the world"}
          ref={svg}
          className={cn(
            "block h-auto w-full select-none",
            shown.k > 1 && (dragging ? "cursor-grabbing" : "cursor-grab"),
            // Zoomed by hand, a finger moves the map; otherwise it scrolls the page.
            moved && "touch-none"
          )}
          onPointerLeave={() => setHover(null)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={(event) => {
            if (!swallowClick.current) return;
            swallowClick.current = false;
            event.stopPropagation();
          }}
        >
          {/* The sea: a click on it steps back out of a country. */}
          <rect
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            className="fill-transparent"
            onClick={() => setFocus(null)}
            onPointerMove={() => setHover(null)}
          />
          <g
            className={cn(
              "ease-emphasized motion-reduce:transition-none",
              // Under the hand it follows at once; a button or a country eases there.
              !dragging && (moved ? "transition-transform duration-300" : "transition-transform duration-700")
            )}
            style={{ transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.k})`, transformOrigin: "0 0" }}
          >
            {world.shapes && (
              <CountryLayer
                shapes={world.shapes}
                areas={countries}
                focus={focus}
                split={regions !== null}
                onRest={rest}
                onFocusShape={focusShape}
                onOpen={open}
              />
            )}
            {regions && <RegionLayer shapes={regions} areas={regionAreas} onRest={rest} onFocusShape={focusShape} />}
          </g>
        </svg>

        {country && (
          <Button variant="secondary" size="sm" className="absolute top-3 left-3" onClick={() => setFocus(null)}>
            <ArrowLeft />
            World
          </Button>
        )}

        {/* Along the top on a phone, where the map is under 200px tall and a
            column of three would fill its side. */}
        <div role="group" aria-label="Zoom" className="absolute top-3 right-3 flex gap-1 sm:top-auto sm:bottom-3 sm:flex-col">
          {moved && (
            <Button
              variant="secondary"
              size="icon-sm"
              className="assistant-pop shadow-sm sm:mb-1"
              aria-label="Reset the view"
              title="Reset the view"
              onClick={() => setManual(null)}
            >
              <RotateCcw />
            </Button>
          )}
          <Button
            variant="secondary"
            size="icon-sm"
            className="shadow-sm"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={!canZoomIn(shown)}
            onClick={() => zoom(ZOOM_STEP)}
          >
            <Plus />
          </Button>
          <Button
            variant="secondary"
            size="icon-sm"
            className="shadow-sm"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={!canZoomOut(shown)}
            onClick={() => zoom(1 / ZOOM_STEP)}
          >
            <Minus />
          </Button>
        </div>

        <ul className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-4 rounded-md bg-card/80 px-2 py-1 text-xs backdrop-blur-sm">
          {MAP_STATES.map((state) => (
            <li key={state} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2.5 rounded-sm", STATE_DOT[state])} />
              {STATE_LABEL[state]}
              {!country && (
                <Mono className="text-xs text-muted-foreground">
                  {Object.values(countries).filter((info) => info.state === state).length}
                </Mono>
              )}
            </li>
          ))}
        </ul>

        {!world.shapes && (
          <div className="absolute inset-0 grid place-items-center">
            <Text variant="small" role="status">
              {world.failed ? "The map could not be drawn. Reload the page to try again." : "Drawing the map…"}
            </Text>
          </div>
        )}

        {hover && hovered?.shape && (
          <div
            role="tooltip"
            className={cn(
              "pointer-events-none absolute z-10 w-72 max-w-full rounded-lg bg-popover p-3 text-popover-foreground shadow-lg ring-1 ring-foreground/10",
              hover.x > MAP_WIDTH * 0.6 ? "-ml-3 -translate-x-full" : "ml-3",
              hover.y > MAP_HEIGHT * 0.5 ? "-mt-3 -translate-y-full" : "mt-3"
            )}
            style={{ left: `${(hover.x / MAP_WIDTH) * 100}%`, top: `${(hover.y / MAP_HEIGHT) * 100}%` }}
          >
            <AreaSummary
              name={hovered.shape.name}
              flag={hover.kind === "country" ? countryFlag(hover.id) : ""}
              state={hovered.info?.state ?? null}
              trips={(hovered.area?.tripIds ?? []).map((id) => map.trips[id])}
              visits={(hovered.area?.visitIds ?? []).flatMap((id) => map.visits?.[id] ?? [])}
              hint={hover.kind === "country" && hovered.shape.hasRegions && hover.id !== focus ? "Click to see its regions" : null}
            />
          </div>
        )}
      </div>

      {country ? (
        <CountryPanel country={country} map={map} area={countries[country.id]} onChanged={onChanged} />
      ) : (
        <WorldPanel map={map} areas={countries} onOpen={open} />
      )}
    </div>
  );
}
