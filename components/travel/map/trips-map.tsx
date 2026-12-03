"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Mono, Text } from "@/components/ui/typography";
import { countryFlag } from "@/lib/travel/airports";
import { areaState } from "@/lib/travel/map";
import { countryView, MAP_HEIGHT, MAP_WIDTH, viewOf, WORLD_VIEW, type MapShape } from "@/lib/travel/map-geometry";
import { cn } from "@/lib/utils";
import type { TravelMap, TravelMapArea } from "@/types/travel";

import { AreaSummary } from "./area-summary";
import { CountryLayer, RegionLayer, type AreaInfo, type AreaKind } from "./map-layers";
import { CountryPanel, WorldPanel } from "./map-panels";
import { MAP_STATES, STATE_DOT, STATE_LABEL } from "./map-style";
import { regionShapes, useMapShapes, WORLD_SHAPES } from "./use-map-shapes";

type Hover = { kind: AreaKind; id: string; x: number; y: number };

function infoOf(areas: Record<string, TravelMapArea>, map: TravelMap): Record<string, AreaInfo> {
  const info: Record<string, AreaInfo> = {};
  for (const [id, area] of Object.entries(areas)) {
    const state = areaState(area.tripIds.map((trip) => map.trips[trip].state));
    if (state) info[id] = { state, trips: area.tripIds.length };
  }
  return info;
}

/**
 * The trips on a map of the world: a country filled once a trip there has
 * begun, in a second colour while it is only planned. Resting on one tells its
 * trips; opening one zooms to it and splits it into its states or provinces,
 * filled the same way.
 */
export function TripsMap({ map }: { map: TravelMap }): React.ReactElement {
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
  // Read by the layers' handlers, which must stay the same functions between renders.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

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
          className="block h-auto w-full select-none"
          onPointerLeave={() => setHover(null)}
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
            className="transition-transform duration-700 ease-emphasized motion-reduce:transition-none"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: "0 0" }}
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
              hint={hover.kind === "country" && hovered.shape.hasRegions && hover.id !== focus ? "Click to see its regions" : null}
            />
          </div>
        )}
      </div>

      {country ? (
        <CountryPanel country={country} map={map} area={countries[country.id]} />
      ) : (
        <WorldPanel map={map} areas={countries} onOpen={open} />
      )}
    </div>
  );
}
