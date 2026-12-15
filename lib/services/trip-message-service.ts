import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { tripMessageCopies, trips } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import { messageSnapshot } from "@/lib/travel/share-message";
import type { RecordTripMessageCopyData } from "@/schemas/travel";
import type { TripMessageCopy } from "@/types/travel";

import { loadTripWithRelations, TRAVELLER_NOT_ON_TRIP } from "./travel-service";

/** The last message copied for each reader of a trip the user owns. */
export async function listTripMessageCopies(tripId: string, userId: string): Promise<TripMessageCopy[]> {
  const rows = await db
    .select({
      memberId: tripMessageCopies.memberId,
      copiedAt: tripMessageCopies.copiedAt,
      items: tripMessageCopies.items,
    })
    .from(tripMessageCopies)
    .innerJoin(trips, eq(trips.id, tripMessageCopies.tripId))
    .where(and(eq(tripMessageCopies.tripId, tripId), eq(trips.userId, userId)))
    // Two tabs copying at once can each leave a row: the newest is the one that counts.
    .orderBy(desc(tripMessageCopies.copiedAt));
  return rows.map((row) => ({ ...row, copiedAt: row.copiedAt.toISOString() }));
}

/**
 * Keeps what the message says right now as the one this reader was last sent.
 * The record is taken from the trip as stored, never from the caller: it is
 * what the next message is compared against.
 */
export async function recordTripMessageCopy(userId: string, data: RecordTripMessageCopyData): Promise<void> {
  // Read outside the transaction: its ten reads share the pool there, and one
  // after another on a transaction's single connection.
  const trip = await loadTripWithRelations(db, data.tripId, userId);
  if (!trip) throw new Error("Trip not found");
  if (data.memberId && !trip.members.some((m) => m.id === data.memberId)) {
    throw new Refusal(TRAVELLER_NOT_ON_TRIP);
  }
  await db.transaction(async (tx) => {
    await tx
      .delete(tripMessageCopies)
      .where(
        and(
          eq(tripMessageCopies.tripId, data.tripId),
          data.memberId ? eq(tripMessageCopies.memberId, data.memberId) : isNull(tripMessageCopies.memberId)
        )
      );
    await tx.insert(tripMessageCopies).values({
      tripId: data.tripId,
      memberId: data.memberId,
      items: messageSnapshot(trip, data.memberId),
    });
  });
}
