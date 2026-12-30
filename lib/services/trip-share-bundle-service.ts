import "server-only";

import { randomBytes } from "node:crypto";
import { cache } from "react";

import { and, asc, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";

import { db } from "@/db";
import { tripMembers, trips, tripShares } from "@/db/schema";
import type { CreateTripShareBundleData } from "@/schemas/travel";
import type { PublicTripBundle, TripShare, TripShareBundle, TripWithRelations } from "@/types/travel";

import { getPublicTripByToken } from "./travel-public-service";
import { getTripWithRelations } from "./travel-service";

const newToken = (): string => randomBytes(24).toString("base64url");

/** A link that still opens: not revoked, and not past its expiry. */
const live = (now: Date) =>
  and(isNull(tripShares.revokedAt), or(isNull(tripShares.expiresAt), gt(tripShares.expiresAt, now)));

/**
 * The trips picked on the list, whole: the list holds a card's worth of each,
 * and a message needs their bookings, travellers and payments. Read when the
 * share dialog opens, never with the list. A trip that is not the user's is
 * left out rather than refused — the dialog shows what it was given.
 */
export async function getTripsForSharing(userId: string, tripIds: string[]): Promise<TripWithRelations[]> {
  const loaded = await Promise.all(tripIds.map((id) => getTripWithRelations(id, userId)));
  return loaded
    .filter((trip): trip is TripWithRelations => trip !== null)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/**
 * One link for several trips: an ordinary share on each, made in one
 * statement so the link never opens on half of them, tied by a token of
 * their own. Each share keeps its own expiry and revoke afterwards.
 */
export async function createTripShareBundle(
  userId: string,
  data: CreateTripShareBundleData
): Promise<{ token: string; shares: TripShare[] }> {
  const tripIds = data.trips.map((t) => t.tripId);
  const memberIds = data.trips.flatMap((t) => (t.memberId ? [t.memberId] : []));
  const [owned, members] = await Promise.all([
    db.select({ id: trips.id }).from(trips).where(and(inArray(trips.id, tripIds), eq(trips.userId, userId))),
    memberIds.length > 0
      ? db.select({ id: tripMembers.id, tripId: tripMembers.tripId }).from(tripMembers).where(inArray(tripMembers.id, memberIds))
      : [],
  ]);
  if (owned.length !== tripIds.length) throw new Error("Trip not found");
  // A traveller is only somebody inside their own trip.
  const tripOf = new Map(members.map((m) => [m.id, m.tripId]));
  for (const t of data.trips) {
    if (t.memberId && tripOf.get(t.memberId) !== t.tripId) throw new Error("Traveller not found on this trip");
  }

  const token = newToken();
  const shares = await db
    .insert(tripShares)
    .values(
      data.trips.map((t) => ({
        tripId: t.tripId,
        token: newToken(),
        bundleToken: token,
        inviteeEmail: data.inviteeEmail ?? null,
        memberId: t.memberId,
        // As a single link does: one made for a traveller is their bill,
        // unless the owner asked for the plans alone.
        showPrices: Boolean(t.memberId) && data.showPrices !== false,
        expiresAt: data.expiresAt ?? null,
      }))
    )
    .returning();
  return { token, shares };
}

/** The user's links for several trips that still open on two or more of them, newest first. */
export async function listTripShareBundles(userId: string): Promise<TripShareBundle[]> {
  const rows = await db
    .select({
      token: tripShares.bundleToken,
      createdAt: tripShares.createdAt,
      expiresAt: tripShares.expiresAt,
      inviteeEmail: tripShares.inviteeEmail,
      memberName: tripMembers.name,
      tripId: trips.id,
      title: trips.title,
    })
    .from(tripShares)
    .innerJoin(trips, eq(trips.id, tripShares.tripId))
    .leftJoin(tripMembers, eq(tripMembers.id, tripShares.memberId))
    .where(and(eq(trips.userId, userId), isNotNull(tripShares.bundleToken), live(new Date())))
    .orderBy(asc(trips.startDate));

  const bundles = new Map<string, TripShareBundle>();
  for (const row of rows) {
    if (!row.token) continue;
    const bundle = bundles.get(row.token);
    if (!bundle) {
      bundles.set(row.token, {
        token: row.token,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        inviteeEmail: row.inviteeEmail,
        memberName: row.memberName,
        trips: [{ tripId: row.tripId, title: row.title }],
      });
      continue;
    }
    bundle.trips.push({ tripId: row.tripId, title: row.title });
    if (row.expiresAt && (!bundle.expiresAt || row.expiresAt < bundle.expiresAt)) bundle.expiresAt = row.expiresAt;
    if (!row.memberName) bundle.memberName = null;
  }
  return [...bundles.values()]
    .filter((bundle) => bundle.trips.length > 1)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Ends every link of a several-trips link at once. Returns the trips it was on. */
export async function revokeTripShareBundle(userId: string, token: string): Promise<string[]> {
  const mine = db.select({ id: trips.id }).from(trips).where(eq(trips.userId, userId));
  const rows = await db
    .update(tripShares)
    .set({ revokedAt: new Date() })
    .where(and(eq(tripShares.bundleToken, token), isNull(tripShares.revokedAt), inArray(tripShares.tripId, mine)))
    .returning({ tripId: tripShares.tripId });
  return rows.map((row) => row.tripId);
}

/**
 * What `/trips/set/{token}` shows: the trips whose links still open, each as
 * its own link would show it — so a trip revoked or expired on its own drops
 * off the page, and a traveller's bill is worked out by the one code that
 * already does it. Null when none is left. No auth: the token is the
 * credential, as on a single link.
 */
export const getPublicTripBundle = cache(async function getPublicTripBundle(
  token: string
): Promise<PublicTripBundle | null> {
  const shares = await db
    .select({ token: tripShares.token })
    .from(tripShares)
    .where(and(eq(tripShares.bundleToken, token), live(new Date())));
  if (shares.length === 0) return null;

  const views = (await Promise.all(shares.map((share) => getPublicTripByToken(share.token)))).filter(
    (view) => view !== null
  );
  if (views.length === 0) return null;
  views.sort((a, b) => a.trip.startDate.localeCompare(b.trip.startDate));

  // Made for one person, who may be written differently on each trip
  // ("Bruno", "Bruno Díaz"): the first trip's spelling names the page.
  const memberName = views.every((view) => view.scope) ? views[0].scope!.memberName : null;
  return {
    memberName,
    inviteeEmail: views[0].share.inviteeEmail,
    trips: views.map(({ trip, share, scope }) => ({
      token: share.token,
      title: trip.title,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      coverPhotoUrl: trip.coverPhotoUrl,
      color: trip.color,
      currency: trip.currency,
      scope,
    })),
  };
});
