import type { TravelMap, TravelMapTrip, TravelMapTripState, Trip, TripItem, TripVisit } from "@/types/travel";

import { homeOrigin, tripPlaces, visitPlaces, type PlaceIndex } from "./places";

export type MapItem = Pick<TripItem, "tripId" | "title" | "category" | "fromCode" | "toCode" | "scheduledOn" | "roundTrip">;
export type MapTripRow = Pick<Trip, "id" | "title" | "destination" | "startDate" | "endDate" | "color">;

export type MapVisitRow = Pick<TripVisit, "id" | "place" | "startedOn" | "endedOn" | "note">;

const HIGHLIGHTS = 4;

export function tripState(trip: Pick<Trip, "startDate" | "endDate">, today: string): TravelMapTripState {
  if (trip.startDate > today) return "upcoming";
  return (trip.endDate ?? trip.startDate) < today ? "past" : "current";
}

/** A country counts as visited once a trip there has begun; until then it is only planned. */
export type AreaState = "visited" | "upcoming" | null;

/** `visits` is how many logged visits the area has: one is enough to have been there. */
export function areaState(states: TravelMapTripState[], visits = 0): AreaState {
  if (visits > 0) return "visited";
  if (states.length === 0) return null;
  return states.some((state) => state !== "upcoming") ? "visited" : "upcoming";
}

function groupBy<T, V>(rows: T[], key: (row: T) => string, value: (row: T) => V): Map<string, V[]> {
  const groups = new Map<string, V[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(value(row));
    else groups.set(key(row), [value(row)]);
  }
  return groups;
}

/**
 * Every trip placed on the map. `trips` come earliest first, `items` in the
 * order each trip travels them, `stops` keyed by nothing but their trip.
 */
export function buildTravelMap(
  index: PlaceIndex,
  trips: MapTripRow[],
  items: MapItem[],
  stops: Array<{ tripId: string; place: string }>,
  today: string,
  /** Places logged as visited outside any trip, earliest first. */
  visits: MapVisitRow[] = []
): TravelMap {
  const itemsOf = groupBy(items, (item) => item.tripId, (item) => item);
  const stopsOf = groupBy(stops, (stop) => stop.tripId, (stop) => stop.place);
  const legsOf = (tripId: string): Array<{ from: string | null; to: string | null }> =>
    (itemsOf.get(tripId) ?? []).filter((i) => i.fromCode || i.toCode).map((i) => ({ from: i.fromCode, to: i.toCode }));

  const home = homeOrigin(trips.map((trip) => legsOf(trip.id)));
  const map: TravelMap = { trips: {}, countries: {}, regions: {}, unplaced: [] };

  for (const trip of trips) {
    const { places, unplaced } = tripPlaces(
      index,
      { destination: trip.destination, legs: legsOf(trip.id), stops: stopsOf.get(trip.id) ?? [] },
      home
    );
    for (const text of unplaced) map.unplaced.push({ tripId: trip.id, title: trip.title, text });
    if (places.length === 0) continue;

    const own = itemsOf.get(trip.id) ?? [];
    const entry: TravelMapTrip = {
      id: trip.id,
      title: trip.title,
      startDate: trip.startDate,
      endDate: trip.endDate,
      state: tripState(trip, today),
      color: trip.color,
      regions: [],
      highlights: own.slice(0, HIGHLIGHTS).map((i) => ({ title: i.title, category: i.category, on: i.scheduledOn })),
      more: Math.max(0, own.length - HIGHLIGHTS),
    };
    map.trips[trip.id] = entry;

    for (const country of new Set(places.map((p) => p.country))) {
      const area = (map.countries[country] ??= { name: index.countryNames.get(country) ?? country, tripIds: [] });
      area.tripIds.push(trip.id);
    }
    for (const region of new Set(places.flatMap((p) => p.region ?? []))) {
      const area = (map.regions[region] ??= { name: index.regionNames.get(region) ?? region, tripIds: [] });
      area.tripIds.push(trip.id);
      entry.regions.push(region);
    }
  }

  for (const visit of visits) {
    const places = visitPlaces(index, visit.place);
    if (places.length === 0) continue;
    (map.visits ??= {})[visit.id] = visit;
    for (const country of new Set(places.map((p) => p.country))) {
      const area = (map.countries[country] ??= { name: index.countryNames.get(country) ?? country, tripIds: [] });
      (area.visitIds ??= []).push(visit.id);
    }
    for (const region of new Set(places.flatMap((p) => p.region ?? []))) {
      const area = (map.regions[region] ??= { name: index.regionNames.get(region) ?? region, tripIds: [] });
      (area.visitIds ??= []).push(visit.id);
    }
  }
  return map;
}

