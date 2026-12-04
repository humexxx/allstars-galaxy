import "server-only";

import { and, asc, count, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { tripItems, tripItemStops, trips, tripVisits } from "@/db/schema";
import { buildTravelMap } from "@/lib/travel/map";
import { foundSuggestions, mergeSuggestions, searchPlaces } from "@/lib/travel/place-search";
import { buildSuggestIndex, suggestPlaces, type PlaceSuggestion, type SuggestIndex } from "@/lib/travel/place-suggest";
import { buildPlaceIndex, visitPlaces, type PlaceIndex } from "@/lib/travel/places";
import type { LogVisitData } from "@/schemas/travel";
import type { TravelMap, VisitArea, VisitPlace } from "@/types/travel";

let index: Promise<PlaceIndex> | null = null;

/** Built once a server instance: 80,000 names are not worth indexing per request, nor loading before a map is asked for. */
function placeIndex(): Promise<PlaceIndex> {
  index ??= Promise.all([import("@/lib/travel/data/gazetteer"), import("@/lib/travel/data/airports")]).then(
    ([{ GAZETTEER }, { AIRPORTS }]) => buildPlaceIndex(GAZETTEER, AIRPORTS.map(([code, , city]) => [code, city] as const))
  );
  return index;
}

/**
 * The user's trips as the countries and regions they touch, read from what
 * each trip already says: nothing is stored about a place, so a trip moves on
 * the map the moment its destination, a stop or a flight is edited.
 */
export async function getTravelMap(userId: string, today: string): Promise<TravelMap> {
  const [own, visits] = await Promise.all([
    db
      .select({
        id: trips.id,
        title: trips.title,
        destination: trips.destination,
        startDate: trips.startDate,
        endDate: trips.endDate,
        color: trips.color,
      })
      .from(trips)
      .where(eq(trips.userId, userId))
      .orderBy(asc(trips.startDate)),
    db
      .select({
        id: tripVisits.id,
        place: tripVisits.place,
        startedOn: tripVisits.startedOn,
        endedOn: tripVisits.endedOn,
        note: tripVisits.note,
      })
      .from(tripVisits)
      .where(eq(tripVisits.userId, userId))
      // Dated ones in order, then the ones nobody put a date on.
      .orderBy(sql`${tripVisits.startedOn} asc nulls last`, asc(tripVisits.createdAt)),
  ]);
  if (own.length === 0 && visits.length === 0) return { trips: {}, countries: {}, regions: {}, unplaced: [] };
  if (own.length === 0) return buildTravelMap(await placeIndex(), [], [], [], today, visits);

  const ids = own.map((trip) => trip.id);
  const [items, stops, places] = await Promise.all([
    db
      .select({
        tripId: tripItems.tripId,
        title: tripItems.title,
        category: tripItems.category,
        fromCode: tripItems.fromCode,
        toCode: tripItems.toCode,
        scheduledOn: tripItems.scheduledOn,
        roundTrip: tripItems.roundTrip,
      })
      .from(tripItems)
      .where(inArray(tripItems.tripId, ids))
      .orderBy(asc(tripItems.scheduledOn), asc(tripItems.sortOrder), asc(tripItems.createdAt)),
    db
      .select({ tripId: tripItems.tripId, place: tripItemStops.place })
      .from(tripItemStops)
      .innerJoin(tripItems, eq(tripItems.id, tripItemStops.itemId))
      .where(inArray(tripItems.tripId, ids))
      .orderBy(asc(tripItemStops.dayNumber)),
    placeIndex(),
  ]);
  return buildTravelMap(places, own, items, stops, today, visits);
}

function named(index: PlaceIndex, text: string): VisitPlace[] {
  return visitPlaces(index, text).map((place) => ({
    country: place.country,
    countryName: index.countryNames.get(place.country) ?? place.country,
    regionName: place.region ? (index.regionNames.get(place.region) ?? null) : null,
  }));
}

let suggestIndex: Promise<SuggestIndex> | null = null;

/**
 * What a half-typed place could be: the app's own names — the ones the map
 * places a trip by — and, for the towns and islands too small for them, the
 * world search. Whatever is offered is something the map can mark.
 */
export async function suggestVisitPlaces(text: string): Promise<PlaceSuggestion[]> {
  suggestIndex ??= import("@/lib/travel/data/gazetteer").then(({ GAZETTEER }) => buildSuggestIndex(GAZETTEER));
  const [own, places, found] = await Promise.all([
    suggestIndex.then((names) => suggestPlaces(names, text)),
    placeIndex(),
    searchPlaces(text.split(",")[0] ?? ""),
  ]);
  return mergeSuggestions(text, own, foundSuggestions(places, found));
}

/** A place as written, as the areas the map fills for it: ISO codes, the region's when the text reaches it. */
export async function placeVisit(text: string): Promise<VisitArea[]> {
  return visitPlaces(await placeIndex(), text);
}

/** Where the map would put a place as written; empty when it knows no such place. */
export async function findVisitPlaces(text: string): Promise<VisitPlace[]> {
  return named(await placeIndex(), text);
}

export async function countVisits(userId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(tripVisits).where(eq(tripVisits.userId, userId));
  return row?.n ?? 0;
}

/**
 * Logs a place the user has been. Refused when the map could not place it —
 * a visit nobody can see is not what they asked for — and when it has not
 * happened yet, which is a trip to plan, not a visit to log.
 */
export async function logVisit(
  userId: string,
  data: LogVisitData,
  today: string
): Promise<{ places: VisitPlace[] } | { error: string }> {
  if ((data.startedOn && data.startedOn > today) || (data.endedOn && data.endedOn > today)) {
    return { error: "That is still ahead. Plan it as a trip instead." };
  }
  const places = await findVisitPlaces(data.place);
  if (places.length === 0) {
    return { error: "We could not find that place. Try a city or a country, like “Tokyo, Japan”." };
  }
  await db.insert(tripVisits).values({ userId, ...data });
  return { places };
}

export async function deleteVisit(userId: string, visitId: string): Promise<void> {
  await db.delete(tripVisits).where(and(eq(tripVisits.id, visitId), eq(tripVisits.userId, userId)));
}
