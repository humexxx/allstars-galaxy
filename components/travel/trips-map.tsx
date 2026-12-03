"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MapPinOff } from "lucide-react";
import type { Topology } from "topojson-specification";

import { Button } from "@/components/ui/button";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { countryFlag } from "@/lib/travel/airports";
import { areaState } from "@/lib/travel/map";
import {
  countryView,
  MAP_HEIGHT,
  MAP_WIDTH,
  shapesOf,
  viewOf,
  WORLD_VIEW,
  type MapShape,
} from "@/lib/travel/map-geometry";
import { cn } from "@/lib/utils";
import { formatDayRange, formatShortDay } from "@/lib/utils/date";
import type { TravelMap, TravelMapArea, TravelMapTrip } from "@/types/travel";

import { CategoryIcon } from "./category";

type AreaState = "visited" | "upcoming" | null;

const shapeFiles = new Map<string, Promise<MapShape[]>>();

/** A shapes file, fetched once a page: the world on opening the map, a country on opening it. */
function loadShapes(url: string): Promise<MapShape[]> {
  let shapes = shapeFiles.get(url);
  if (!shapes) {
    shapes = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json() as Promise<Topology>;
      })
      .then(shapesOf);
    shapes.catch(() => shapeFiles.delete(url));
    shapeFiles.set(url, shapes);
  }
  return shapes;
}

function tripPath(id: string): string {
  return `/portal/entertainment/travel-planner/${id}`;
}

const STATE_LABEL = { visited: "Visited", upcoming: "Upcoming" } as const;
const STATE_FILL = { visited: "fill-chart-1", upcoming: "fill-chart-2" } as const;
const STATE_DOT = { visited: "bg-chart-1", upcoming: "bg-chart-2" } as const;

const TRIP_STATE_LABEL = { past: "Visited", current: "There now", upcoming: "Upcoming" } as const;

type Hover = { kind: "country" | "region"; id: string; x: number; y: number };

/**
 * The trips on a map of the world: a country filled once a trip there has
 * begun, in a second colour while it is only planned. Resting on one tells its
 * trips; opening one zooms to it and splits it into its states or provinces,
 * filled the same way.
 */
export function TripsMap({ map }: { map: TravelMap }): React.ReactElement {
  const [world, setWorld] = useState<MapShape[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [regions, setRegions] = useState<{ of: string; shapes: MapShape[] } | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadShapes("/geo/world.json").then(
      (shapes) => live && setWorld(shapes),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, []);

  const stateOf = useCallback(
    (area: TravelMapArea | undefined): AreaState => areaState((area?.tripIds ?? []).map((id) => map.trips[id].state)),
    [map]
  );

  const country = focus ? (world?.find((shape) => shape.id === focus) ?? null) : null;
  const ownRegions = regions && regions.of === focus ? regions.shapes : null;

  useEffect(() => {
    if (!country?.hasRegions) return;
    let live = true;
    loadShapes(`/geo/admin1/${country.id}.json`).then(
      (shapes) => live && setRegions({ of: country.id, shapes }),
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [country]);

  useEffect(() => {
    if (!focus) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setFocus(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  const view = useMemo(() => {
    if (!country) return WORLD_VIEW;
    if (!ownRegions) return viewOf([country.frame]);
    return countryView(country, ownRegions, new Set(Object.keys(map.regions)));
  }, [country, ownRegions, map]);

  const open = (id: string): void => {
    setHover(null);
    setFocus(id);
  };

  const pointAt = (event: React.PointerEvent): { x: number; y: number } | null => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || event.pointerType === "touch") return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * MAP_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT,
    };
  };
  const rest = (kind: Hover["kind"], id: string) => (event: React.PointerEvent) => {
    const at = pointAt(event);
    if (at) setHover({ kind, id, ...at });
  };
  /** A shape's own centre on screen, for a tooltip opened without a pointer. */
  const centreOf = (shape: MapShape): { x: number; y: number } => ({
    x: shape.centre[0] * view.k + view.x,
    y: shape.centre[1] * view.k + view.y,
  });

  const counts = useMemo(() => {
    const states = Object.values(map.countries).map(stateOf);
    return { visited: states.filter((s) => s === "visited").length, upcoming: states.filter((s) => s === "upcoming").length };
  }, [map, stateOf]);

  const hovered =
    hover &&
    (hover.kind === "country"
      ? { shape: world?.find((s) => s.id === hover.id), area: map.countries[hover.id] }
      : { shape: ownRegions?.find((s) => s.id === hover.id), area: map.regions[hover.id] });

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
            {world?.map((shape) => {
              const area = map.countries[shape.id];
              const state = stateOf(area);
              const split = shape.id === focus && ownRegions !== null;
              return (
                <path
                  key={shape.id}
                  d={shape.d}
                  vectorEffect="non-scaling-stroke"
                  data-country={shape.id}
                  data-state={state ?? undefined}
                  {...(area && {
                    tabIndex: 0,
                    role: "button",
                    "aria-label": `${shape.name}: ${STATE_LABEL[state!].toLowerCase()}, ${tripCount(area.tripIds.length)}`,
                    onFocus: () => setHover({ kind: "country", id: shape.id, ...centreOf(shape) }),
                    onBlur: () => setHover(null),
                    onKeyDown: (event: React.KeyboardEvent) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      open(shape.id);
                    },
                  })}
                  className={cn(
                    "cursor-pointer stroke-card outline-none transition-opacity duration-500 focus-visible:stroke-ring motion-reduce:transition-none",
                    state ? STATE_FILL[state] : "fill-muted-foreground/25",
                    // Its regions are drawn over it; the rest of the world steps back.
                    split ? "opacity-0" : focus && shape.id !== focus ? "opacity-30 hover:opacity-50" : "hover:opacity-80"
                  )}
                  onPointerMove={rest("country", shape.id)}
                  onClick={() => open(shape.id)}
                />
              );
            })}
            {ownRegions?.map((shape) => {
              const state = stateOf(map.regions[shape.id]);
              return (
                <path
                  key={shape.id}
                  d={shape.d}
                  vectorEffect="non-scaling-stroke"
                  data-region={shape.id}
                  data-state={state ?? undefined}
                  className={cn(
                    "animate-in stroke-card duration-700 fade-in-0 hover:opacity-80 motion-reduce:animate-none",
                    state ? STATE_FILL[state] : "fill-muted-foreground/35"
                  )}
                  onPointerMove={rest("region", shape.id)}
                />
              );
            })}
          </g>
        </svg>

        {country && (
          <div className="absolute top-3 left-3 flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setFocus(null)}>
              <ArrowLeft />
              World
            </Button>
          </div>
        )}

        <ul className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-4 rounded-md bg-card/80 px-2 py-1 text-xs backdrop-blur-sm">
          {(["visited", "upcoming"] as const).map((state) => (
            <li key={state} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2.5 rounded-sm", STATE_DOT[state])} />
              {STATE_LABEL[state]}
              {!country && <Mono className="text-xs text-muted-foreground">{counts[state]}</Mono>}
            </li>
          ))}
        </ul>

        {!world && (
          <div className="absolute inset-0 grid place-items-center">
            <Text variant="small" role="status">
              {failed ? "The map could not be loaded. Reload the page to try again." : "Drawing the map…"}
            </Text>
          </div>
        )}

        {hover && hovered?.shape && (
          <div
            role="tooltip"
            className={cn(
              "pointer-events-none absolute z-10 w-72 max-w-full rounded-lg bg-popover p-3 text-popover-foreground shadow-lg ring-1 ring-foreground/10",
              hover.x > MAP_WIDTH * 0.6 ? "-translate-x-full -ml-3" : "ml-3",
              hover.y > MAP_HEIGHT * 0.5 ? "-translate-y-full -mt-3" : "mt-3"
            )}
            style={{ left: `${(hover.x / MAP_WIDTH) * 100}%`, top: `${(hover.y / MAP_HEIGHT) * 100}%` }}
          >
            <AreaSummary
              name={hovered.shape.name}
              flag={hover.kind === "country" ? countryFlag(hover.id) : ""}
              state={stateOf(hovered.area)}
              trips={(hovered.area?.tripIds ?? []).map((id) => map.trips[id])}
              hint={hover.kind === "country" && hovered.shape.hasRegions && hover.id !== focus ? "Click to see its regions" : null}
            />
          </div>
        )}
      </div>

      {country ? (
        <CountryPanel country={country} map={map} stateOf={stateOf} />
      ) : (
        <WorldPanel map={map} stateOf={stateOf} onOpen={open} />
      )}
    </div>
  );
}

function tripCount(n: number): string {
  return n === 1 ? "1 trip" : `${n} trips`;
}

const SUMMARY_TRIPS = 3;

/** What a country or a region answers when rested on: its trips, and the first of each one's itinerary. */
function AreaSummary({
  name,
  flag,
  state,
  trips,
  hint,
}: {
  name: string;
  flag: string;
  state: AreaState;
  trips: TravelMapTrip[];
  hint: string | null;
}): React.ReactElement {
  // The next thing to happen first: a trip under way, then the planned, then the latest past.
  const ordered = [
    ...trips.filter((t) => t.state === "current"),
    ...trips.filter((t) => t.state === "upcoming"),
    ...trips.filter((t) => t.state === "past").reverse(),
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-sm font-medium">
          {flag && <span aria-hidden>{flag} </span>}
          {name}
        </span>
        {state && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 rounded-sm", STATE_DOT[state])} />
            {STATE_LABEL[state]}
          </span>
        )}
      </div>
      {ordered.length === 0 && <span className="text-xs text-muted-foreground">No trips here yet</span>}
      {ordered.slice(0, SUMMARY_TRIPS).map((trip, n) => (
        <div key={trip.id} className="flex flex-col gap-1 border-t pt-2">
          <span className="flex items-center gap-1.5 text-xs font-medium">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: trip.color }} />
            <span className="truncate">{trip.title}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDayRange(trip.startDate, trip.endDate)}
            {trip.state === "current" && " · there now"}
          </span>
          {/* The itinerary of the one trip the reader is most likely asking about. */}
          {n === 0 && trip.highlights.length > 0 && (
            <ul className="mt-1 flex flex-col gap-1">
              {trip.highlights.map((item, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <CategoryIcon category={item.category} className="size-5 [&_svg]:size-3" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {item.on && <Mono className="shrink-0 text-2xs text-muted-foreground">{formatShortDay(item.on)}</Mono>}
                </li>
              ))}
              {trip.more > 0 && <li className="text-2xs text-muted-foreground">and {trip.more} more on the itinerary</li>}
            </ul>
          )}
        </div>
      ))}
      {ordered.length > SUMMARY_TRIPS && (
        <span className="text-2xs text-muted-foreground">and {tripCount(ordered.length - SUMMARY_TRIPS)} more</span>
      )}
      {hint && <span className="text-2xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

type StateOf = (area: TravelMapArea | undefined) => AreaState;

/** Under the whole world: the countries as a list, which is also how a keyboard or a phone opens one. */
function WorldPanel({
  map,
  stateOf,
  onOpen,
}: {
  map: TravelMap;
  stateOf: StateOf;
  onOpen: (country: string) => void;
}): React.ReactElement {
  const countries = Object.entries(map.countries).sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const groups = (["visited", "upcoming"] as const)
    .map((state) => ({ state, countries: countries.filter(([, area]) => stateOf(area) === state) }))
    .filter((group) => group.countries.length > 0);
  // One line a place however many trips name it.
  const unplaced = [...new Set(map.unplaced.map((u) => u.text))];

  return (
    <div className="flex flex-col gap-6">
      {groups.length === 0 && (
        <Text variant="small">
          None of your trips is on the map yet. Write a city or a country in a trip&apos;s destination and it appears here.
        </Text>
      )}
      {groups.map(({ state, countries: list }) => (
        <section key={state} className="flex flex-col gap-3">
          <Eyebrow asChild>
            <h2>{STATE_LABEL[state]}</h2>
          </Eyebrow>
          <ul className="flex flex-wrap gap-2">
            {list.map(([code, area]) => (
              <li key={code}>
                <Button variant="outline" size="sm" onClick={() => onOpen(code)}>
                  <span aria-hidden>{countryFlag(code)}</span>
                  {area.name}
                  <Mono className="text-xs text-muted-foreground">{area.tripIds.length}</Mono>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {unplaced.length > 0 && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <MapPinOff aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Not on the map: {unplaced.join(", ")}. Add its city or country to the trip&apos;s destination to place it.
          </span>
        </p>
      )}
    </div>
  );
}

/** Under one country: its trips, each a way into the trip, with the regions it touches there. */
function CountryPanel({
  country,
  map,
  stateOf,
}: {
  country: MapShape;
  map: TravelMap;
  stateOf: StateOf;
}): React.ReactElement {
  const area = map.countries[country.id];
  const state = stateOf(area);
  const trips = (area?.tripIds ?? []).map((id) => map.trips[id]);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline gap-3">
        <Heading level="h3" asChild>
          <h2>
            <span aria-hidden>{countryFlag(country.id)} </span>
            {country.name}
          </h2>
        </Heading>
        <Text variant="small">{state ? `${STATE_LABEL[state]} · ${tripCount(trips.length)}` : "No trips here yet"}</Text>
      </div>
      {trips.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip) => {
            const here = trip.regions.filter((code) => code.startsWith(`${country.id}-`)).map((code) => map.regions[code].name);
            return (
              <li key={trip.id}>
                <Link
                  href={tripPath(trip.id)}
                  className="flex h-full flex-col gap-1 rounded-lg bg-card p-3 ring-1 ring-foreground/10 transition-shadow hover:shadow-md hover:ring-foreground/15"
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: trip.color }} />
                    <span className="truncate">{trip.title}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {TRIP_STATE_LABEL[trip.state]} · {formatDayRange(trip.startDate, trip.endDate)}
                  </span>
                  {here.length > 0 && <span className="text-xs text-muted-foreground">{here.join(" · ")}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
