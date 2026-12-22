import "server-only";

import { Refusal } from "@/lib/errors/refusal";

import { randomBytes } from "node:crypto";
import { cache } from "react";

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, notInArray, sql, type SQL } from "drizzle-orm";

import { db, type DbTx } from "@/db";
import { paidAmount } from "@/lib/travel/currency";
import { tripCost } from "@/lib/travel/pricing";
import { itemCost } from "@/lib/travel/pricing";

/** `[{ itemId, memberId }]` → `Map<itemId, memberId[]>`, for payers and attendees alike. */
function groupByItem(rows: { itemId: string; memberId: string }[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.itemId) ?? [];
    list.push(row.memberId);
    map.set(row.itemId, list);
  }
  return map;
}

export type Tx = DbTx;
import {
  trips,
  tripContributions,
  tripItems,
  tripItemAttendees,
  tripItemDiscounts,
  tripItemPayers,
  tripItemStops,
  tripMembers,
  tripPhotos,
  tripShares,
} from "@/db/schema";
import type {
  DashboardTravelFeaturedTrip,
  DashboardTravelSummary,
  DashboardTravelTripState,
  TripItemCategory,
  PublicTripItem,
  PublicTripScope,
  PublicTripView,
  Trip,
  TripContribution,
  TripItem,
  TripItemWithStops,
  TripPhoto,
  TripShare,
  TripProgress,
  TripWithRelations,
} from "@/types/travel";
import type {
  CreateTripData,
  CreateTripShareData,
  TripContributionData,
  UpdateTripContributionData,
  TripItemData,
  TripPhotoData,
  UpdateTripData,
  UpdateTripItemData,
  UpdateTripShareExpiryData,
  MoveTripItemData,
  ReorderTripItemsData,
} from "@/schemas/travel";

import {
  itemConcerns,
  splitTrip,
  withSavings,
  type SplitItem,
  type SplitMember,
} from "@/lib/travel/split";

import { ensureOwnedRow } from "./ownership";

// ---------- helpers ----------

async function ensureTripOwnership(tripId: string, userId: string): Promise<void> {
  await ensureOwnedRow({
    table: trips,
    idColumn: trips.id,
    id: tripId,
    userId,
    entity: "Trip",
  });
}

/**
 * A member id is only meaningful inside its own trip.
 *
 * The foreign key proves the row exists; it says nothing about *which* trip it
 * belongs to. Scoping a share or a payment to a member borrowed from another
 * trip would otherwise be accepted.
 */
async function ensureMemberBelongsToTrip(
  memberId: string,
  tripId: string
): Promise<void> {
  const [row] = await db
    .select({ id: tripMembers.id })
    .from(tripMembers)
    .where(and(eq(tripMembers.id, memberId), eq(tripMembers.tripId, tripId)));
  if (!row) throw new Refusal(TRAVELLER_NOT_ON_TRIP);
}

// URL-safe random token. 24 bytes → 32 chars base64url, ~192 bits of entropy.
// More than enough that brute-force enumeration is impractical without rate
// limits — and we still index the column uniquely as a defense in depth.
function generateShareToken(): string {
  return randomBytes(24).toString("base64url");
}

function tripState(trip: Trip, today: string): DashboardTravelTripState {
  const lastDay = trip.endDate ?? trip.startDate;
  if (lastDay < today) return "past";
  if (trip.startDate > today) return "upcoming";
  return "in_progress";
}

/**
 * A trip's columns from validated input — one mapping for the trip form and
 * the travel assistant, so the two can never save the same input differently.
 */
export function tripRowValues(
  data: CreateTripData
): Omit<typeof trips.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt"> {
  return {
    title: data.title,
    destination: data.destination ?? null,
    description: data.description ?? null,
    startDate: data.startDate,
    endDate: data.endDate ?? null,
    coverPhotoUrl: data.coverPhotoUrl ?? null,
    currency: data.currency,
    color: data.color,
  };
}

/**
 * A new item's place: after everything already on the trip.
 *
 * Order only reads within a day, so the trip's highest is far enough — and it
 * is one expression inside the insert, not a read before it. At the old flat
 * 0 a new item landed above a day somebody had just put in order.
 */
export function nextItemOrder(tripId: string): SQL<number> {
  return sql<number>`(select coalesce(max(sort_order), -1) + 1 from trip_items where trip_id = ${tripId})`;
}

/** An item's columns from validated input; see `tripRowValues`. */
export function itemRowValues(
  data: TripItemData
): Omit<typeof tripItems.$inferInsert, "id" | "tripId" | "sortOrder" | "createdAt" | "updatedAt"> {
  return {
    title: data.title,
    category: data.category,
    link: data.link ?? null,
    videoUrl: data.videoUrl ?? null,
    fromCode: data.fromCode ?? null,
    toCode: data.toCode ?? null,
    roundTrip: data.roundTrip ?? false,
    tentative: data.tentative ?? false,
    priceMax: data.priceMax ?? null,
    priceUnit: data.priceUnit ?? "total",
    endsOn: data.endsOn ?? null,
    price: data.price ?? null,
    ...moneyColumns(data),
    scheduledOn: data.scheduledOn ?? null,
    notes: data.notes ?? null,
  };
}

/** The currency columns of an item or a payment: both null for the trip's own currency. */
export function moneyColumns(data: {
  currency?: string | null;
  exchangeRate?: string | null;
}): { currency: string | null; exchangeRate: string | null } {
  if (!data.currency) return { currency: null, exchangeRate: null };
  if (!data.exchangeRate) throw new Refusal(`Say what one ${data.currency} is worth in the trip's currency`);
  return { currency: data.currency, exchangeRate: data.exchangeRate };
}

/**
 * One rate per currency per trip: a row saved in a currency sets what every
 * other item and payment of the trip in that currency converts at. An item in
 * euros and the payment that covers it must not drift apart by the day each
 * was typed in. A row saved in the trip's own currency is plainly that.
 */
async function alignTripRate(
  exec: typeof db | Tx,
  tripId: string,
  money: { currency: string | null; exchangeRate: string | null }
): Promise<{ currency: string | null; exchangeRate: string | null }> {
  if (!money.currency || !money.exchangeRate) return { currency: null, exchangeRate: null };
  const [trip] = await exec.select({ currency: trips.currency }).from(trips).where(eq(trips.id, tripId));
  if (!trip || trip.currency === money.currency) return { currency: null, exchangeRate: null };
  await exec
    .update(tripItems)
    .set({ exchangeRate: money.exchangeRate })
    .where(and(eq(tripItems.tripId, tripId), eq(tripItems.currency, money.currency)));
  await exec
    .update(tripContributions)
    .set({ exchangeRate: money.exchangeRate })
    .where(and(eq(tripContributions.tripId, tripId), eq(tripContributions.currency, money.currency)));
  return money;
}

// ---------- trip CRUD ----------

export async function listUserTrips(userId: string): Promise<Trip[]> {
  return db
    .select()
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(asc(trips.startDate));
}

/**
 * What each trip still ahead costs and how much of it is paid, by trip id.
 *
 * Priced the way `loadTripWithRelations` prices the trip's own page (same
 * items, same order, same split), so a card can never say another figure than
 * the page it opens — but read for every trip at once, one query per relation,
 * and without the photos, shares and stops a figure never reads. Only trips
 * not over yet: a finished trip's card has nothing left to track.
 */
export async function listTripProgress(userId: string, today: string): Promise<Record<string, TripProgress>> {
  const ahead = await db
    .select({ id: trips.id })
    .from(trips)
    // A trip without an end date lasts its first day, as the cards read it.
    .where(and(eq(trips.userId, userId), gte(sql`coalesce(${trips.endDate}, ${trips.startDate})`, today)));
  if (ahead.length === 0) return {};
  const ids = ahead.map((t) => t.id);

  const [items, members, contributions, payers, attendees, discounts] = await Promise.all([
    db
      .select()
      .from(tripItems)
      .where(inArray(tripItems.tripId, ids))
      .orderBy(asc(tripItems.scheduledOn), asc(tripItems.sortOrder), asc(tripItems.createdAt)),
    db
      .select({
        tripId: tripMembers.tripId,
        id: tripMembers.id,
        name: tripMembers.name,
        sharePercent: tripMembers.sharePercent,
        discountPercent: tripMembers.discountPercent,
      })
      .from(tripMembers)
      .where(inArray(tripMembers.tripId, ids))
      .orderBy(asc(tripMembers.sortOrder), asc(tripMembers.createdAt)),
    db
      .select({
        tripId: tripContributions.tripId,
        amount: tripContributions.amount,
        currency: tripContributions.currency,
        exchangeRate: tripContributions.exchangeRate,
      })
      .from(tripContributions)
      .where(inArray(tripContributions.tripId, ids))
      // The page's order, so the sum is added up the same way.
      .orderBy(desc(tripContributions.paidOn), desc(tripContributions.createdAt)),
    db
      .select({ itemId: tripItemPayers.itemId, memberId: tripItemPayers.memberId })
      .from(tripItemPayers)
      .innerJoin(tripItems, eq(tripItemPayers.itemId, tripItems.id))
      .where(inArray(tripItems.tripId, ids)),
    db
      .select({ itemId: tripItemAttendees.itemId, memberId: tripItemAttendees.memberId })
      .from(tripItemAttendees)
      .innerJoin(tripItems, eq(tripItemAttendees.itemId, tripItems.id))
      .where(inArray(tripItems.tripId, ids)),
    loadItemDiscounts(db, ids),
  ]);

  const payersByItem = groupByItem(payers);
  const attendeesByItem = groupByItem(attendees);
  const itemsByTrip = groupByTrip(items);
  const membersByTrip = groupByTrip(members);
  const paidByTrip = new Map<string, number>();
  for (const c of contributions) {
    paidByTrip.set(c.tripId, (paidByTrip.get(c.tripId) ?? 0) + paidAmount(c));
  }

  const progress: Record<string, TripProgress> = {};
  for (const id of ids) {
    const memberViews = (membersByTrip.get(id) ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      sharePercent: m.sharePercent === null ? null : Number(m.sharePercent),
      discountPercent: m.discountPercent === null ? null : Number(m.discountPercent),
    }));
    const priced = withSavings(
      (itemsByTrip.get(id) ?? []).map((i) => ({
        ...i,
        payerIds: payersByItem.get(i.id) ?? [],
        attendeeIds: attendeesByItem.get(i.id) ?? [],
        discounts: discounts.get(i.id) ?? {},
      })),
      memberViews
    );
    const cost = tripCost(priced, Math.max(1, memberViews.length));
    if (cost.high === 0) continue;
    progress[id] = { low: cost.low, high: cost.high, paid: paidByTrip.get(id) ?? 0 };
  }
  return progress;
}

function groupByTrip<T extends { tripId: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.tripId) ?? [];
    list.push(row);
    map.set(row.tripId, list);
  }
  return map;
}

/**
 * Wrapped in React's `cache()` so calls from `generateMetadata` and the page
 * body within the same request hit the DB once. Args are part of the cache
 * key, so the per-user filter remains safe.
 */
export const getTripWithRelations = cache(
  (tripId: string, userId: string): Promise<TripWithRelations | null> =>
    loadTripWithRelations(db, tripId, userId)
);

/**
 * The trip as the page draws it, read through `exec` — the database, or an
 * open transaction, which is how the travel assistant shows a proposal as the
 * trip would look with it applied.
 */
export async function loadTripWithRelations(
  exec: typeof db | Tx,
  tripId: string,
  userId: string
): Promise<TripWithRelations | null> {
  const [trip] = await exec
    .select()
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  if (!trip) return null;

  const [items, photos, shares, stops, members, contributions, payers, attendees, discounts] =
    await Promise.all([
    exec
      .select()
      .from(tripItems)
      .where(eq(tripItems.tripId, tripId))
      .orderBy(asc(tripItems.scheduledOn), asc(tripItems.sortOrder), asc(tripItems.createdAt)),
    exec
      .select()
      .from(tripPhotos)
      .where(eq(tripPhotos.tripId, tripId))
      .orderBy(asc(tripPhotos.sortOrder), asc(tripPhotos.createdAt)),
    exec
      .select()
      .from(tripShares)
      .where(eq(tripShares.tripId, tripId))
      .orderBy(asc(tripShares.createdAt)),
    // Every stop for this trip in one query, attached to its item below. A
    // query per item would be N+1 for something that is at most a couple of
    // dozen rows.
    exec
      .select({
        id: tripItemStops.id,
        itemId: tripItemStops.itemId,
        dayNumber: tripItemStops.dayNumber,
        stopOn: tripItemStops.stopOn,
        place: tripItemStops.place,
        note: tripItemStops.note,
      })
      .from(tripItemStops)
      .innerJoin(tripItems, eq(tripItemStops.itemId, tripItems.id))
      .where(eq(tripItems.tripId, tripId))
      .orderBy(asc(tripItemStops.dayNumber)),
    exec
      .select({
        id: tripMembers.id,
        name: tripMembers.name,
        email: tripMembers.email,
        sharePercent: tripMembers.sharePercent,
        discountPercent: tripMembers.discountPercent,
      })
      .from(tripMembers)
      .where(eq(tripMembers.tripId, tripId))
      .orderBy(asc(tripMembers.sortOrder), asc(tripMembers.createdAt)),
    exec
      .select()
      .from(tripContributions)
      .where(eq(tripContributions.tripId, tripId))
      // Newest first: a payment log is read from the top, and the question it
      // answers is "did the last one land", not "what happened first".
      .orderBy(desc(tripContributions.paidOn), desc(tripContributions.createdAt)),
    // Who covers what, in one query for the trip. `splitTrip` has honoured
    // this since it was written; nothing ever loaded it, so every item was
    // divided among everybody.
    exec
      .select({ itemId: tripItemPayers.itemId, memberId: tripItemPayers.memberId })
      .from(tripItemPayers)
      .innerJoin(tripItems, eq(tripItemPayers.itemId, tripItems.id))
      .where(eq(tripItems.tripId, tripId)),
    // And who is actually ON each item, which is a different question.
    exec
      .select({ itemId: tripItemAttendees.itemId, memberId: tripItemAttendees.memberId })
      .from(tripItemAttendees)
      .innerJoin(tripItems, eq(tripItemAttendees.itemId, tripItems.id))
      .where(eq(tripItems.tripId, tripId)),
    loadItemDiscounts(exec, tripId),
  ]);

  const stopsByItem = new Map<string, typeof stops>();
  for (const stop of stops) {
    const list = stopsByItem.get(stop.itemId) ?? [];
    list.push(stop);
    stopsByItem.set(stop.itemId, list);
  }

  // A photo belongs to one place or the other: the trip's own photos take
  // turns on its banner, and an item's photos travel with the item.
  const payersByItem = groupByItem(payers);
  const attendeesByItem = groupByItem(attendees);

  const photosByItem = new Map<string, typeof photos>();
  for (const photo of photos) {
    if (!photo.itemId) continue;
    const list = photosByItem.get(photo.itemId) ?? [];
    list.push(photo);
    photosByItem.set(photo.itemId, list);
  }

  const memberViews = members.map((m) => ({
    ...m,
    sharePercent: m.sharePercent === null ? null : Number(m.sharePercent),
    discountPercent: m.discountPercent === null ? null : Number(m.discountPercent),
  }));

  return {
    ...trip,
    items: withSavings(
      items.map((i) => ({
        ...i,
        stops: stopsByItem.get(i.id) ?? [],
        photos: photosByItem.get(i.id) ?? [],
        payerIds: payersByItem.get(i.id) ?? [],
        attendeeIds: attendeesByItem.get(i.id) ?? [],
        discounts: discounts.get(i.id) ?? {},
      })),
      memberViews
    ),
    photos: photos.filter((p) => !p.itemId),
    shares,
    contributions,
    members: memberViews,
  };
}

export async function createTrip(
  userId: string,
  data: CreateTripData
): Promise<Trip> {
  const [trip] = await db
    .insert(trips)
    .values({ userId, ...tripRowValues(data) })
    .returning();
  return trip;
}

export async function updateTrip(
  userId: string,
  data: UpdateTripData
): Promise<Trip> {
  await ensureTripOwnership(data.id, userId);
  await ensureCurrencyCanChange(db, data.id, data.currency);
  const [trip] = await db
    .update(trips)
    .set({ ...tripRowValues(data), updatedAt: new Date() })
    // Owner in the WHERE as well as the pre-check: the check and the write are
    // two statements, and the write must not trust what was true between them.
    .where(and(eq(trips.id, data.id), eq(trips.userId, userId)))
    .returning();
  if (!trip) throw new Error("Trip not found");
  return trip;
}

/**
 * Every rate on a trip says what another currency is worth in the trip's, so
 * the trip's currency cannot change under them.
 */
export async function ensureCurrencyCanChange(
  exec: typeof db | Tx,
  tripId: string,
  currency: string | undefined
): Promise<void> {
  if (!currency) return;
  const [trip] = await exec.select({ currency: trips.currency }).from(trips).where(eq(trips.id, tripId));
  if (!trip || trip.currency === currency) return;
  const [item] = await exec
    .select({ id: tripItems.id })
    .from(tripItems)
    .where(and(eq(tripItems.tripId, tripId), isNotNull(tripItems.currency)))
    .limit(1);
  const [payment] = await exec
    .select({ id: tripContributions.id })
    .from(tripContributions)
    .where(and(eq(tripContributions.tripId, tripId), isNotNull(tripContributions.currency)))
    .limit(1);
  if (item || payment) {
    throw new Refusal(
      "This trip has prices or payments in other currencies. Put them in the trip's currency before changing it."
    );
  }
}

export async function deleteTrip(userId: string, tripId: string): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await db.delete(trips).where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
}

// ---------- items ----------

/**
 * Replaces one of an item's member lists wholesale.
 *
 * Delete-then-insert rather than a diff: the set is at most a handful of rows
 * and reconciling it would be more code than it saves. Members are checked
 * against the trip for the same reason everything else here is — the foreign
 * key proves the row exists, not which trip it belongs to.
 *
 * Takes the table because payers and attendees differ in nothing else, and two
 * copies of this drift the moment one of them is fixed.
 */
export const TRAVELLER_NOT_ON_TRIP = "Traveller not found on this trip";

export async function setItemMembers(
  table: typeof tripItemPayers | typeof tripItemAttendees,
  tx: Tx,
  tripId: string,
  itemId: string,
  memberIds: string[]
): Promise<void> {
  await tx.delete(table).where(eq(table.itemId, itemId));
  if (memberIds.length === 0) return;

  const valid = await tx
    .select({ id: tripMembers.id })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), inArray(tripMembers.id, memberIds)));
  if (valid.length !== memberIds.length) {
    throw new Refusal(TRAVELLER_NOT_ON_TRIP);
  }

  await tx.insert(table).values(memberIds.map((memberId) => ({ itemId, memberId })));
}

/**
 * Each item's discounts for a trip, as `{ memberId: percent }` by item id.
 * One query for the trip, like the payers and the attendees.
 */
async function loadItemDiscounts(
  exec: typeof db | Tx,
  tripIds: string | string[]
): Promise<Map<string, Record<string, number>>> {
  const rows = await exec
    .select({
      itemId: tripItemDiscounts.itemId,
      memberId: tripItemDiscounts.memberId,
      percent: tripItemDiscounts.percent,
    })
    .from(tripItemDiscounts)
    .innerJoin(tripItems, eq(tripItemDiscounts.itemId, tripItems.id))
    .where(typeof tripIds === "string" ? eq(tripItems.tripId, tripIds) : inArray(tripItems.tripId, tripIds));
  const byItem = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const map = byItem.get(row.itemId) ?? {};
    map[row.memberId] = Number(row.percent);
    byItem.set(row.itemId, map);
  }
  return byItem;
}

/**
 * Replace an item's discounts. The members are checked against the trip for
 * the reason `setItemMembers` gives: the foreign key proves the traveller
 * exists, not that they are on this trip.
 */
export async function setItemDiscounts(
  tx: Tx,
  tripId: string,
  itemId: string,
  discounts: { memberId: string; percent: number }[]
): Promise<void> {
  await tx.delete(tripItemDiscounts).where(eq(tripItemDiscounts.itemId, itemId));
  if (discounts.length === 0) return;

  const ids = [...new Set(discounts.map((d) => d.memberId))];
  if (ids.length !== discounts.length) throw new Refusal("A traveller has two discounts on this item");
  const valid = await tx
    .select({ id: tripMembers.id })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), inArray(tripMembers.id, ids)));
  if (valid.length !== ids.length) throw new Refusal(TRAVELLER_NOT_ON_TRIP);

  await tx
    .insert(tripItemDiscounts)
    .values(discounts.map((d) => ({ itemId, memberId: d.memberId, percent: String(d.percent) })));
}

export async function addTripItem(
  userId: string,
  tripId: string,
  data: TripItemData
): Promise<TripItem> {
  await ensureTripOwnership(tripId, userId);
  // Three tables in one save. Without a transaction a rejected traveller left
  // the item written and its member lists half-replaced — the item silently
  // becoming everybody's while the user was told the save failed.
  return db.transaction(async (tx) => {
  const money = await alignTripRate(tx, tripId, moneyColumns(data));
  const [row] = await tx
    .insert(tripItems)
    .values({ tripId, ...itemRowValues(data), ...money, sortOrder: data.sortOrder ?? nextItemOrder(tripId) })
    .returning();
  // A brand-new row has nothing to clear, so only a named list is worth a
  // round trip here. On update it is unconditional — clearing is meaningful.
  if (data.payerIds?.length) {
    await setItemMembers(tripItemPayers, tx, tripId, row.id, data.payerIds);
  }
  if (data.attendeeIds?.length) {
    await setItemMembers(tripItemAttendees, tx, tripId, row.id, data.attendeeIds);
  }
  if (data.discounts?.length) await setItemDiscounts(tx, tripId, row.id, data.discounts);
  return row;
  });
}

export async function updateTripItem(
  userId: string,
  tripId: string,
  data: UpdateTripItemData
): Promise<TripItem> {
  await ensureTripOwnership(tripId, userId);
  return db.transaction(async (tx) => {
  const money = await alignTripRate(tx, tripId, moneyColumns(data));
  const [row] = await tx
    .update(tripItems)
    .set({ ...itemRowValues(data), ...money, sortOrder: data.sortOrder, updatedAt: new Date() })
    .where(and(eq(tripItems.id, data.id), eq(tripItems.tripId, tripId)))
    .returning();
  // The item can be gone — deleted in another tab while this dialog was open.
  // `moveTripItem` has always guarded this; without it `row.id` below is a
  // TypeError instead of a message.
  if (!row) throw new Error("Item not found on this trip");
  // Always, not only when non-empty: clearing the list is how an item goes
  // back to the trip's own split.
  await setItemMembers(tripItemPayers, tx, tripId, row.id, data.payerIds ?? []);
  await setItemMembers(tripItemAttendees, tx, tripId, row.id, data.attendeeIds ?? []);
  // Unlike the lists above, absent means untouched: see the schema.
  if (data.discounts) await setItemDiscounts(tx, tripId, row.id, data.discounts);
  return row;
  });
}

/** Just the dates. See `moveTripItemSchema` for why nothing else travels. */
export async function moveTripItem(
  userId: string,
  tripId: string,
  data: MoveTripItemData
): Promise<TripItem> {
  await ensureTripOwnership(tripId, userId);
  const [row] = await db
    .update(tripItems)
    .set({ scheduledOn: data.scheduledOn, endsOn: data.endsOn ?? null, updatedAt: new Date() })
    .where(and(eq(tripItems.id, data.id), eq(tripItems.tripId, tripId)))
    .returning();
  if (!row) throw new Error("Item not found on this trip");
  return row;
}

/**
 * One day's items, in the order given.
 *
 * A single statement: half a day renumbered is an order nobody chose. Ids that
 * are not this trip's match nothing, so a list from a stale page cannot reach
 * into another trip.
 */
export async function reorderTripItems(
  userId: string,
  tripId: string,
  data: ReorderTripItemsData
): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await setItemOrder(db, tripId, data.itemIds);
}

/** `itemIds` numbered in the order given; the caller has checked the trip. */
export async function setItemOrder(exec: typeof db | Tx, tripId: string, itemIds: string[]): Promise<void> {
  const places = sql.join(
    itemIds.map((id, i) => sql`when ${tripItems.id} = ${id} then ${i}::real`),
    sql` `
  );
  await exec
    .update(tripItems)
    .set({ sortOrder: sql`case ${places} else ${tripItems.sortOrder} end` })
    .where(and(eq(tripItems.tripId, tripId), inArray(tripItems.id, itemIds)));
}

export async function deleteTripItem(
  userId: string,
  tripId: string,
  itemId: string
): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await db
    .delete(tripItems)
    .where(and(eq(tripItems.id, itemId), eq(tripItems.tripId, tripId)));
}

// ---------- photos ----------

export async function addTripPhoto(
  userId: string,
  tripId: string,
  data: TripPhotoData
): Promise<TripPhoto> {
  await ensureTripOwnership(tripId, userId);
  if (data.itemId) {
    const [item] = await db
      .select({ id: tripItems.id })
      .from(tripItems)
      .where(and(eq(tripItems.id, data.itemId), eq(tripItems.tripId, tripId)));
    if (!item) throw new Error("Item not found");
  }
  const [row] = await db
    .insert(tripPhotos)
    .values({
      tripId,
      itemId: data.itemId ?? null,
      url: data.url,
      storagePath: data.storagePath ?? null,
      source: data.source,
      caption: data.caption ?? null,
      sortOrder: data.sortOrder ?? 0,
    })
    .returning();
  return row;
}

/**
 * The storage keys of a trip's uploaded pictures, or of one item's. Read
 * before the delete that cascades their rows away, so the files can follow.
 */
export async function listUploadedPhotoPaths(
  userId: string,
  tripId: string,
  itemId?: string
): Promise<string[]> {
  await ensureTripOwnership(tripId, userId);
  const rows = await db
    .select({ storagePath: tripPhotos.storagePath })
    .from(tripPhotos)
    .where(
      and(
        eq(tripPhotos.tripId, tripId),
        eq(tripPhotos.source, "upload"),
        itemId ? eq(tripPhotos.itemId, itemId) : undefined
      )
    );
  return rows.flatMap((r) => (r.storagePath ? [r.storagePath] : []));
}

export async function deleteTripPhoto(
  userId: string,
  tripId: string,
  photoId: string
): Promise<TripPhoto | null> {
  await ensureTripOwnership(tripId, userId);
  const [removed] = await db
    .delete(tripPhotos)
    .where(and(eq(tripPhotos.id, photoId), eq(tripPhotos.tripId, tripId)))
    .returning();
  return removed ?? null;
}

// ---------- shares ----------

export async function createTripShare(
  userId: string,
  tripId: string,
  data: CreateTripShareData
): Promise<TripShare> {
  await ensureTripOwnership(tripId, userId);
  if (data.memberId) await ensureMemberBelongsToTrip(data.memberId, tripId);

  const [row] = await db
    .insert(tripShares)
    .values({
      tripId,
      token: generateShareToken(),
      inviteeEmail: data.inviteeEmail ?? null,
      memberId: data.memberId ?? null,
      // A link scoped to one traveller exists to show that traveller their
      // own bill, so it carries prices unless the caller says otherwise. An
      // unscoped link keeps the cautious default.
      showPrices: data.showPrices ?? Boolean(data.memberId),
      expiresAt: data.expiresAt ?? null,
    })
    .returning();
  return row;
}

export async function revokeTripShare(
  userId: string,
  tripId: string,
  shareId: string
): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await db
    .update(tripShares)
    .set({ revokedAt: new Date() })
    .where(and(eq(tripShares.id, shareId), eq(tripShares.tripId, tripId)));
}

export async function deleteTripShare(
  userId: string,
  tripId: string,
  shareId: string
): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await db
    .delete(tripShares)
    .where(and(eq(tripShares.id, shareId), eq(tripShares.tripId, tripId)));
}

/**
 * Sets when a link stops working, and touches nothing else on it.
 *
 * An expired link may be given a future expiry, which brings it back. A
 * revoked one may not: revoking is the owner saying the link is finished,
 * and a later edit to its expiry must not quietly reopen it. So the revoked
 * filter is in the WHERE rather than in a read before it.
 *
 * Returns null when no live share with that id is on this trip.
 */
export async function updateTripShareExpiry(
  userId: string,
  tripId: string,
  data: UpdateTripShareExpiryData
): Promise<TripShare | null> {
  await ensureTripOwnership(tripId, userId);
  const [row] = await db
    .update(tripShares)
    .set({ expiresAt: data.expiresAt })
    .where(
      and(
        eq(tripShares.id, data.shareId),
        eq(tripShares.tripId, tripId),
        isNull(tripShares.revokedAt)
      )
    )
    .returning();
  return row ?? null;
}

// ---------- contributions ----------

/**
 * Records money a traveller has actually handed over.
 *
 * The member is re-checked against this trip rather than trusted from the
 * request. The foreign key only proves the id names *a* member somewhere —
 * without this check a caller could credit a payment against a stranger's
 * trip and read the balance back through their own.
 */
export async function addTripContribution(
  userId: string,
  tripId: string,
  data: TripContributionData,
  /** The reader's today as YYYY-MM-DD (`getRequestTodayIso`): an undated payment was made today. */
  today: string
): Promise<TripContribution> {
  await ensureTripOwnership(tripId, userId);
  await ensureMemberBelongsToTrip(data.memberId, tripId);

  return db.transaction(async (tx) => {
    const money = await alignTripRate(tx, tripId, moneyColumns(data));
    const [row] = await tx
      .insert(tripContributions)
      .values({
        tripId,
        memberId: data.memberId,
        amount: data.amount,
        ...money,
        note: data.note ?? null,
        paidOn: data.paidOn ?? today,
      })
      .returning();
    return row;
  });
}

export async function updateTripContribution(
  userId: string,
  tripId: string,
  data: UpdateTripContributionData
): Promise<TripContribution> {
  await ensureTripOwnership(tripId, userId);
  // One transaction: a payment deleted in another tab must not leave the
  // trip's other rows moved to a rate whose save failed.
  return db.transaction(async (tx) => {
  const money = await alignTripRate(tx, tripId, moneyColumns(data));
  const [row] = await tx
    .update(tripContributions)
    .set({
      amount: data.amount,
      ...money,
      note: data.note ?? null,
      // No `?? today` here, unlike the insert: on an update, null means
      // "no date recorded", and defaulting it re-stamped a payment with today
      // every time somebody edited only its note.
      paidOn: data.paidOn ?? null,
    })
    // Scoped to the trip as well as the row: the id alone would let a caller
    // edit a payment recorded against somebody else's trip.
    .where(
      and(eq(tripContributions.id, data.id), eq(tripContributions.tripId, tripId))
    )
    .returning();
  if (!row) throw new Error("Payment not found on this trip");
  return row;
  });
}

export async function deleteTripContribution(
  userId: string,
  tripId: string,
  contributionId: string
): Promise<void> {
  await ensureTripOwnership(tripId, userId);
  await db
    .delete(tripContributions)
    .where(
      and(
        eq(tripContributions.id, contributionId),
        eq(tripContributions.tripId, tripId)
      )
    );
}

/**
 * Resolves a public share token to the trip view rendered on `/trips/{token}`.
 *
 * Returns null when:
 *   - the token doesn't exist
 *   - the share has been revoked
 *   - the share has expired
 *
 * No auth required — the token IS the credential. Callers should never expose
 * trip ownership data (userId) or other shares of the same trip back to the
 * public renderer.
 *
 * `React.cache()` so `generateMetadata` and the page body share one DB hit per
 * request — same reason `getTripWithRelations` is wrapped.
 */
export const getPublicTripByToken = cache(async function getPublicTripByToken(
  token: string
): Promise<PublicTripView | null> {
  const [share] = await db
    .select()
    .from(tripShares)
    .where(and(eq(tripShares.token, token), isNull(tripShares.revokedAt)));
  if (!share) return null;
  if (share.expiresAt && share.expiresAt.getTime() < Date.now()) return null;

  const [trip] = await db.select().from(trips).where(eq(trips.id, share.tripId));
  if (!trip) return null;

  const scopedTo = share.memberId;

  // Everything the page needs in one round of queries. The scope's members
  // and payments do not depend on the items or the photos, so awaiting them
  // afterwards would have cost a second round trip for no ordering reason —
  // and at ~86ms each that is the whole budget of a small page.
  const [items, photos, stops, payers, attendees, scopeRows, memberCount, discounts] = await Promise.all([
    db
      .select()
      .from(tripItems)
      .where(eq(tripItems.tripId, trip.id))
      .orderBy(asc(tripItems.scheduledOn), asc(tripItems.sortOrder), asc(tripItems.createdAt)),
    db
      .select()
      .from(tripPhotos)
      .where(eq(tripPhotos.tripId, trip.id))
      .orderBy(asc(tripPhotos.sortOrder), asc(tripPhotos.createdAt)),
    // A cruise's ports are half of what its row says, so a link that hides
    // them shows a booking rather than a journey. One query for the trip,
    // attached below — a query per item would be N+1.
    db
      .select({
        id: tripItemStops.id,
        itemId: tripItemStops.itemId,
        dayNumber: tripItemStops.dayNumber,
        stopOn: tripItemStops.stopOn,
        place: tripItemStops.place,
        note: tripItemStops.note,
      })
      .from(tripItemStops)
      .innerJoin(tripItems, eq(tripItemStops.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id))
      .orderBy(asc(tripItemStops.dayNumber)),
    // Who covers what, in one query for the trip. `splitTrip` has honoured
    // this since it was written; nothing ever loaded it, so every item was
    // divided among everybody.
    db
      .select({ itemId: tripItemPayers.itemId, memberId: tripItemPayers.memberId })
      .from(tripItemPayers)
      .innerJoin(tripItems, eq(tripItemPayers.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id)),
    // And who is on each item — what a scoped link narrows to.
    db
      .select({ itemId: tripItemAttendees.itemId, memberId: tripItemAttendees.memberId })
      .from(tripItemAttendees)
      .innerJoin(tripItems, eq(tripItemAttendees.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id)),
    // The scope is a bill, so a link without prices has none — and does not
    // read the payments it would only have to hide.
    scopedTo && share.showPrices ? loadScopeRows(trip.id, scopedTo) : null,
    // A whole-trip figure sizes a per-person fare by the party, as the
    // planner does. Only the count is read.
    !scopedTo && share.showPrices
      ? db.$count(tripMembers, eq(tripMembers.tripId, trip.id))
      : null,
    share.showPrices ? loadTripDiscounts(trip.id) : null,
  ]);

  const stopsByItem = new Map<string, typeof stops>();
  for (const stop of stops) {
    const list = stopsByItem.get(stop.itemId) ?? [];
    list.push(stop);
    stopsByItem.set(stop.itemId, list);
  }

  const payersByItem = groupByItem(payers);
  const attendeesByItem = groupByItem(attendees);

  const photosByItem = new Map<string, typeof photos>();
  for (const photo of photos) {
    if (!photo.itemId) continue;
    const list = photosByItem.get(photo.itemId) ?? [];
    list.push(photo);
    photosByItem.set(photo.itemId, list);
  }

  const enriched = await discounted(
    trip.id,
    items.map((i) => ({
      ...i,
      stops: stopsByItem.get(i.id) ?? [],
      photos: photosByItem.get(i.id) ?? [],
      payerIds: payersByItem.get(i.id) ?? [],
      attendeeIds: attendeesByItem.get(i.id) ?? [],
    })),
    discounts,
    scopeRows?.members
  );

  // A link made for one traveller shows that traveller's trip: Ana's flight
  // from Mexico is not a $0 line on Jafet's page, it is not on his page at
  // all. Narrowed on who is ON the item, not who pays for it — the festival
  // is all four travellers' even though two of them cover it. The split
  // still runs over every item, so the totals are unaffected.
  //
  // Built from the items already in hand rather than fetched again — and
  // from the enriched ones, or a scoped link would split a festival ticket
  // among people who are not going to it.
  const scoped = scopeRows && scopedTo ? buildScope(scopeRows, enriched, scopedTo) : null;
  const pricing: PublicPricing | null = !share.showPrices
    ? null
    : scoped
      ? { lines: scoped.lines }
      : // A scoped link whose traveller is gone falls back to the trip, and
        // its party is the members loaded for the split.
        { partySize: Math.max(1, memberCount ?? scopeRows?.members.length ?? 0) };
  const visible = (
    scopedTo
      ? enriched.filter((i) => itemConcerns(i.attendeeIds, scopedTo))
      : enriched
  ).map((item) => toPublicItem(item, pricing));

  return {
    trip,
    items: visible,
    photos: photos.filter((p) => !p.itemId),
    share,
    scope: scoped?.scope ?? null,
  };
});

/**
 * How a link that shows money costs its items: the scoped traveller's share
 * of each (`lines`, from `buildScope`), or each item whole, sized by the
 * party the way the planner sizes it.
 */
type PublicPricing =
  | { lines: Map<string, { low: number; high: number }> }
  | { partySize: number };

/**
 * One item as a public link may carry it — see `PublicTripItem`.
 *
 * Field by field, so a column added to `trip_items` stays on the server until
 * somebody decides a link may show it. The member lists did their work in the
 * narrowing and the split; they never cross. A link without prices (`pricing`
 * null) loses the money and the notes here, not in the renderer:
 * `share.showPrices` only ever gated what was drawn, and View Source still
 * showed every figure.
 *
 * A whole item is costed exactly as the planner costs it, attendees over the
 * party, so a shared "trip total" is the planner's. The arithmetic travels as
 * numbers — the unit price, the unit and how many times it applies — and on a
 * scoped link not at all: that figure is a share, and the fare behind it is
 * everybody else's as well.
 */
function toPublicItem(
  item: TripItemWithStops,
  pricing: PublicPricing | null
): PublicTripItem {
  let cost: PublicTripItem["cost"] = null;
  let rate: PublicTripItem["rate"] = null;
  if (pricing && item.price !== null && !item.tentative) {
    if ("lines" in pricing) {
      cost = pricing.lines.get(item.id) ?? { low: 0, high: 0 };
    } else {
      const c = itemCost(item, pricing.partySize);
      cost = { low: c.low, high: c.high };
      if (item.priceUnit !== "total") {
        // A public page is in the trip's currency throughout.
        const low = (c.unitLow ?? 0) * c.rate;
        rate = {
          low,
          high: Math.max(low, (c.unitHigh ?? 0) * c.rate),
          unit: item.priceUnit,
          times: c.times,
        };
      }
    }
  }

  return {
    id: item.id,
    title: item.title,
    category: item.category,
    link: item.link,
    videoUrl: item.videoUrl,
    fromCode: item.fromCode,
    toCode: item.toCode,
    roundTrip: item.roundTrip,
    tentative: item.tentative,
    scheduledOn: item.scheduledOn,
    endsOn: item.endsOn,
    stops: item.stops,
    photos: item.photos,
    cost,
    rate,
    notes: pricing ? item.notes : null,
  };
}

/**
 * The rows a scoped link needs, fetched alongside everything else.
 *
 * Split from the arithmetic so the queries can join the page's one round of
 * IO instead of forming a second one behind it.
 */
type SplitMemberRow = {
  id: string;
  name: string;
  sharePercent: string | null;
  discountPercent: string | null;
};

type ScopeRows = {
  members: SplitMemberRow[];
  paidRows: { amount: string; currency: string | null; exchangeRate: string | null }[];
};

function toSplitMember(m: SplitMemberRow): SplitMember {
  return {
    id: m.id,
    name: m.name,
    sharePercent: m.sharePercent === null ? null : Number(m.sharePercent),
    discountPercent: m.discountPercent === null ? null : Number(m.discountPercent),
  };
}

/** What the split reads of a trip's travellers, in their order. */
async function loadSplitMembers(tripId: string): Promise<SplitMemberRow[]> {
  return db
    .select({
      id: tripMembers.id,
      name: tripMembers.name,
      sharePercent: tripMembers.sharePercent,
      discountPercent: tripMembers.discountPercent,
    })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId))
    .orderBy(asc(tripMembers.sortOrder), asc(tripMembers.createdAt));
}

type TripDiscounts = {
  byItem: Map<string, Record<string, number>>;
  /** Whether any traveller has a trip-wide discount. */
  anyMember: boolean;
};

/**
 * A trip's discounts, read alongside everything else. Most trips have none,
 * and saying so here is what lets a whole-trip total go on reading only the
 * travellers' count.
 */
async function loadTripDiscounts(tripId: string): Promise<TripDiscounts> {
  const [byItem, members] = await Promise.all([
    loadItemDiscounts(db, tripId),
    db
      .select({ id: tripMembers.id })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), isNotNull(tripMembers.discountPercent))),
  ]);
  return { byItem, anyMember: members.length > 0 };
}

/**
 * The items with what the discounts take off each (`withSavings`).
 *
 * Only a trip that has a discount reads its travellers here — their shares
 * decide how much a discount is worth — and none of them leaves the server.
 */
async function discounted<T extends Omit<SplitItem, "discounts">>(
  tripId: string,
  items: T[],
  discounts: TripDiscounts | null,
  members?: SplitMemberRow[]
): Promise<(T & Pick<SplitItem, "discounts"> & { saved?: { low: number; high: number } })[]> {
  if (!discounts || (discounts.byItem.size === 0 && !discounts.anyMember)) return items;
  const rows = members ?? (await loadSplitMembers(tripId));
  return withSavings(
    items.map((i) => ({ ...i, discounts: discounts.byItem.get(i.id) ?? {} })),
    rows.map(toSplitMember)
  );
}

async function loadScopeRows(
  tripId: string,
  memberId: string
): Promise<ScopeRows> {
  const [members, paidRows] = await Promise.all([
    loadSplitMembers(tripId),
    db
      .select({
        amount: tripContributions.amount,
        currency: tripContributions.currency,
        exchangeRate: tripContributions.exchangeRate,
      })
      .from(tripContributions)
      .where(
        and(
          eq(tripContributions.tripId, tripId),
          eq(tripContributions.memberId, memberId)
        )
      ),
  ]);
  return { members, paidRows };
}

/**
 * One traveller's own view of the trip, worked out here rather than in the
 * browser.
 *
 * Splitting the cost needs every member — their count sets the party size and
 * their percentages set the shares — but only the named traveller's figures
 * are returned. Sending the full member list to the page and filtering there
 * would put the other travellers' names and balances in the payload of a link
 * created specifically to hide them.
 *
 * `lines` is what each item costs this traveller, for `toPublicItem` to put
 * on the item in place of the item's own price.
 */
function buildScope(
  rows: ScopeRows,
  items: TripItemWithStops[],
  memberId: string
): { scope: PublicTripScope; lines: Map<string, { low: number; high: number }> } | null {
  const { members, paidRows } = rows;

  const me = members.find((m) => m.id === memberId);
  // The traveller was removed from the trip after the link went out. The
  // column is ON DELETE SET NULL so this is nearly unreachable, but a link
  // that silently reports somebody else's bill would be far worse than one
  // that falls back to the trip.
  if (!me) return null;

  const shares = splitTrip(
    items.map((i) => ({
      id: i.id,
      title: i.title,
      price: i.price,
      priceMax: i.priceMax,
      priceUnit: i.priceUnit,
      currency: i.currency,
      exchangeRate: i.exchangeRate,
      tentative: i.tentative,
      scheduledOn: i.scheduledOn,
      endsOn: i.endsOn,
      payerIds: i.payerIds,
      attendeeIds: i.attendeeIds,
      discounts: i.discounts,
    })),
    members.map(toSplitMember)
  );

  const mine = shares.find((sh) => sh.memberId === memberId);
  if (!mine) return null;

  return {
    scope: {
      memberName: me.name,
      owedLow: mine.owedLow,
      owedHigh: mine.owedHigh,
      paid: paidRows.reduce((sum, r) => sum + paidAmount(r), 0),
    },
    lines: new Map(mine.lines.map((l) => [l.itemId, { low: l.low, high: l.high }])),
  };
}

// ---------- Dashboard summary ----------

/** One trip as the dashboard card shows it: its state, who is going and what is next. */
async function featuredTrip(pick: Trip, today: string): Promise<DashboardTravelFeaturedTrip> {
  const [items, travellers] = await Promise.all([
    db
      .select({
        title: tripItems.title,
        category: tripItems.category,
        scheduledOn: tripItems.scheduledOn,
        endsOn: tripItems.endsOn,
        sortOrder: tripItems.sortOrder,
      })
      .from(tripItems)
      .where(eq(tripItems.tripId, pick.id)),
    db.$count(tripMembers, eq(tripMembers.tripId, pick.id)),
  ]);
  const state = tripState(pick, today);
  return {
    ...pick,
    state,
    itemCount: items.length,
    travellers,
    next: nextOnItinerary(items, state, today),
  };
}

/**
 * What the trip has coming: its first dated entry before it starts, the first
 * one not yet over while it is under way, nothing once it has ended.
 */
function nextOnItinerary(
  items: {
    title: string;
    category: TripItemCategory;
    scheduledOn: string | null;
    endsOn: string | null;
    sortOrder: number;
  }[],
  state: DashboardTravelTripState,
  today: string
): DashboardTravelFeaturedTrip["next"] {
  if (state === "past") return null;
  const [first] = items
    .filter((i) => i.scheduledOn && (state === "upcoming" || (i.endsOn ?? i.scheduledOn) >= today))
    .sort(
      (a, b) =>
        (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.sortOrder - b.sortOrder
    );
  return first?.scheduledOn
    ? { title: first.title, category: first.category, on: first.scheduledOn }
    : null;
}

/** How many trips the dashboard card shows. */
const FEATURED_TRIPS = 2;

export async function getDashboardTravelSummary(
  userId: string,
  /**
   * The reader's today as YYYY-MM-DD (`getRequestTodayIso`). The server's own
   * clock is UTC, a day ahead of anybody west of Greenwich every evening —
   * enough to call a trip that ends tonight "past".
   */
  today: string
): Promise<DashboardTravelSummary> {
  const all = await db
    .select()
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(asc(trips.startDate));

  if (all.length === 0) {
    return { totalTrips: 0, upcomingCount: 0, inProgressCount: 0, featured: [] };
  }

  const inProgress = all.filter((t) => tripState(t, today) === "in_progress");
  const upcoming = all.filter((t) => tripState(t, today) === "upcoming");
  const past = all.filter((t) => tripState(t, today) === "past");

  // What is happening, then what is next, then the latest memory to fill the
  // second slot: the card shows two side by side on a wide screen.
  const picks = [...inProgress, ...upcoming, ...past.reverse()].slice(0, FEATURED_TRIPS);

  const featured = await Promise.all(picks.map((pick) => featuredTrip(pick, today)));

  return {
    totalTrips: all.length,
    upcomingCount: upcoming.length,
    inProgressCount: inProgress.length,
    featured,
  };
}

/**
 * Replace an item's itinerary wholesale.
 *
 * Delete-then-insert inside one transaction rather than diffing: the list is a
 * couple of dozen rows, it is edited as a block, and a diff would have to
 * reason about renumbered days for no benefit the user can see.
 *
 * Ownership is checked through the item's trip, so a stop can never be written
 * onto somebody else's cruise.
 */
export async function setTripItemStops(
  userId: string,
  tripId: string,
  itemId: string,
  stops: {
    dayNumber: number;
    stopOn?: string | null;
    place: string;
    note?: string | null;
  }[]
): Promise<void> {
  const [owned] = await db
    .select({ id: tripItems.id })
    .from(tripItems)
    .innerJoin(trips, eq(tripItems.tripId, trips.id))
    .where(
      and(
        eq(tripItems.id, itemId),
        eq(tripItems.tripId, tripId),
        eq(trips.userId, userId)
      )
    );
  if (!owned) throw new Error("Item not found");

  await db.transaction(async (tx) => {
    await tx.delete(tripItemStops).where(eq(tripItemStops.itemId, itemId));
    if (stops.length === 0) return;
    await tx.insert(tripItemStops).values(
      stops.map((s) => ({
        itemId,
        dayNumber: s.dayNumber,
        stopOn: s.stopOn ?? null,
        place: s.place,
        note: s.note ?? null,
      }))
    );
  });
}

/**
 * Replace the traveller list wholesale.
 *
 * Same reasoning as the itinerary: it is edited as one list, and a per-row API
 * would leave a trip half-populated whenever one row failed. Removing somebody
 * cascades their per-item payer rows, which is what should happen — a person
 * who is not on the trip cannot be paying for part of it.
 */
export async function setTripMembers(
  userId: string,
  tripId: string,
  members: {
    id?: string;
    name: string;
    email?: string | null;
    sharePercent?: number | null;
    discountPercent?: number | null;
  }[]
): Promise<void> {
  const [owned] = await db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  if (!owned) throw new Error("Trip not found");

  await db.transaction(async (tx) => {
    const keep = members.map((m) => m.id).filter((id): id is string => !!id);
    // The FK sets trip_shares.member_id to NULL when a traveller goes, and a
    // NULL scope is the WHOLE trip — a link made to show one person their bill
    // would start publishing everyone's itinerary and prices. Revoke first.
    await tx
      .update(tripShares)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(tripShares.tripId, tripId),
          isNotNull(tripShares.memberId),
          isNull(tripShares.revokedAt),
          ...(keep.length > 0 ? [notInArray(tripShares.memberId, keep)] : [])
        )
      );
    await tx
      .delete(tripMembers)
      .where(
        keep.length > 0
          ? and(eq(tripMembers.tripId, tripId), notInArray(tripMembers.id, keep))
          : eq(tripMembers.tripId, tripId)
      );

    for (const [i, m] of members.entries()) {
      const values = {
        tripId,
        name: m.name,
        email: m.email ?? null,
        sharePercent: m.sharePercent === null || m.sharePercent === undefined
          ? null
          : String(m.sharePercent),
        // Absent leaves a stored discount alone: a caller that never showed
        // it must not wipe it by saving the list.
        ...(m.discountPercent === undefined
          ? {}
          : { discountPercent: m.discountPercent === null ? null : String(m.discountPercent) }),
        sortOrder: i,
      };
      if (m.id) {
        // Scoped to this trip: a member id borrowed from somebody else's trip
        // would otherwise be overwritten and re-parented onto this one.
        await tx
          .update(tripMembers)
          .set(values)
          .where(and(eq(tripMembers.id, m.id), eq(tripMembers.tripId, tripId)));
      } else {
        await tx.insert(tripMembers).values(values);
      }
    }
  });
}
