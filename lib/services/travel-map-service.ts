import "server-only";

import { asc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { tripItems, tripItemStops, trips } from "@/db/schema";
import { buildTravelMap } from "@/lib/travel/map";
import { buildPlaceIndex, type PlaceIndex } from "@/lib/travel/places";
import type { TravelMap } from "@/types/travel";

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
  const own = await db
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
    .orderBy(asc(trips.startDate));
  if (own.length === 0) return { trips: {}, countries: {}, regions: {}, unplaced: [] };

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
  return buildTravelMap(places, own, items, stops, today);
}
