"use server";

import { refresh, revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  deleteVisit,
  findVisitPlaces,
  getTravelMap,
  logVisit,
  suggestVisitPlaces,
} from "@/lib/services/travel-map-service";
import type { PlaceSuggestion } from "@/lib/travel/place-suggest";
import {
  addTripItem,
  addTripPhoto,
  createTrip,
  createTripShare,
  deleteTrip,
  deleteTripItem,
  deleteTripPhoto,
  listUploadedPhotoPaths,
  deleteTripShare,
  revokeTripShare,
  updateTrip,
  updateTripItem,
  updateTripShareExpiry,
  moveTripItem,
  reorderTripItems,
  setTripItemStops,
  setTripMembers,
  addTripContribution,
  updateTripContribution,
  deleteTripContribution,
} from "@/lib/services/travel-service";
import { lookUpExchangeRate } from "@/lib/services/exchange-rate-service";
import { recordTripMessageCopy } from "@/lib/services/trip-message-service";
import { z } from "zod";

import { idSchema } from "@/schemas/common";
import {
  createTripSchema,
  createTripShareSchema,
  recordTripMessageCopySchema,
  type RecordTripMessageCopyData,
  tripItemSchema,
  tripPhotoSchema,
  updateTripItemSchema,
  moveTripItemSchema,
  reorderTripItemsSchema,
  updateTripSchema,
  updateTripShareExpirySchema,
  type CreateTripInput,
  type CreateTripShareInput,
  type UpdateTripShareExpiryInput,
  type TripItemInput,
  type TripPhotoInput,
  type UpdateTripInput,
  type UpdateTripItemInput,
  type MoveTripItemData,
  type ReorderTripItemsData,
  setItemStopsSchema,
  type SetItemStopsData,
  setTripMembersSchema,
  type SetTripMembersData,
  tripChildIdsSchema,
  logVisitSchema,
  visitPlaceSchema,
  type LogVisitInput,
  tripContributionSchema,
  updateTripContributionSchema,
  type TripContributionData,
  type UpdateTripContributionData,
} from "@/schemas/travel";
import { getRequestTodayIso } from "@/lib/utils/request-today";
import type { TravelMap, Trip, TripContribution, TripItem, TripPhoto, TripShare, VisitPlace } from "@/types/travel";

const TRIP_LIST_PATH = "/portal/entertainment/travel-planner";

function pathForTrip(tripId: string): string {
  return `${TRIP_LIST_PATH}/${tripId}`;
}

/**
 * The trip page, plus the dashboard when the change is one its travel card
 * shows (dates, items, prices, travellers). Photos, shares and payments are
 * not on the card, so they leave the dashboard alone. The dashboard is
 * refreshed, never revalidated: see `revalidatePlans` in finance-plans.ts.
 */
function revalidateTrip(tripId: string, { dashboard }: { dashboard: boolean }): void {
  revalidatePath(pathForTrip(tripId));
  if (dashboard) refresh();
}

/**
 * Removes uploaded pictures whose rows are gone. Never fails the action: the
 * row is deleted either way, and a file left behind is only wasted space.
 */
async function removeUploadedPhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { createClient } = await import("@/lib/supabase-server");
    const supabase = await createClient();
    const { error } = await supabase.storage.from("trip-photos").remove(paths);
    if (error) console.warn("[travel action] storage cleanup failed:", error.message);
  } catch (err) {
    console.warn("[travel action] storage cleanup failed:", err);
  }
}

// ---------- trips ----------

export async function createTripAction(input: CreateTripInput): Promise<ActionResult<Trip>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = createTripSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const trip = await createTrip(ctx.effectiveUserId, parsed.data);
    await logImpersonatedMutation({
      action: "trip.create",
      entityTable: "trips",
      entityId: trip.id,
      after: trip,
    });
    revalidatePath(TRIP_LIST_PATH);
    refresh();
    return { success: true, data: trip };
  });
}

export async function updateTripAction(input: UpdateTripInput): Promise<ActionResult<Trip>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = updateTripSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const trip = await updateTrip(ctx.effectiveUserId, parsed.data);
    await logImpersonatedMutation({
      action: "trip.update",
      entityTable: "trips",
      entityId: trip.id,
      after: trip,
    });
    revalidatePath(TRIP_LIST_PATH);
    revalidateTrip(parsed.data.id, { dashboard: true });
    return { success: true, data: trip };
  });
}

export async function deleteTripAction(tripId: string): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = idSchema.safeParse(tripId);
    if (!parsed.success) return { success: false, error: "Invalid id" };
    const uploads = await listUploadedPhotoPaths(ctx.effectiveUserId, parsed.data);
    await deleteTrip(ctx.effectiveUserId, parsed.data);
    await removeUploadedPhotos(uploads);
    await logImpersonatedMutation({
      action: "trip.delete",
      entityTable: "trips",
      entityId: parsed.data,
    });
    revalidatePath(TRIP_LIST_PATH);
    refresh();
    return { success: true };
  });
}

// ---------- items ----------

export async function addTripItemAction(
  tripId: string,
  input: TripItemInput
): Promise<ActionResult<TripItem>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = tripItemSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const row = await addTripItem(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripItem.create",
      entityTable: "trip_items",
      entityId: row.id,
    });
    revalidateTrip(idParsed.data, { dashboard: true });
    return { success: true, data: row };
  });
}

export async function updateTripItemAction(
  tripId: string,
  input: UpdateTripItemInput
): Promise<ActionResult<TripItem>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = updateTripItemSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const row = await updateTripItem(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripItem.update",
      entityTable: "trip_items",
      entityId: row.id,
    });
    revalidateTrip(idParsed.data, { dashboard: true });
    return { success: true, data: row };
  });
}

export async function moveTripItemAction(
  tripId: string,
  input: MoveTripItemData
): Promise<ActionResult<TripItem>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = moveTripItemSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const row = await moveTripItem(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripItem.move",
      entityTable: "trip_items",
      entityId: row.id,
      metadata: { scheduledOn: parsed.data.scheduledOn, endsOn: parsed.data.endsOn ?? null },
    });
    revalidateTrip(idParsed.data, { dashboard: true });
    return { success: true, data: row };
  });
}

/** One day's items put in the order the user dragged them into. */
export async function reorderTripItemsAction(
  tripId: string,
  input: ReorderTripItemsData
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = reorderTripItemsSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    await reorderTripItems(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripItem.reorder",
      entityTable: "trips",
      entityId: idParsed.data,
      metadata: { itemIds: parsed.data.itemIds },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true };
  });
}

export async function deleteTripItemAction(
  tripId: string,
  itemId: string
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const tripIdParsed = idSchema.safeParse(tripId);
    const itemIdParsed = idSchema.safeParse(itemId);
    if (!tripIdParsed.success || !itemIdParsed.success) {
      return { success: false, error: "Invalid id" };
    }
    const uploads = await listUploadedPhotoPaths(
      ctx.effectiveUserId,
      tripIdParsed.data,
      itemIdParsed.data
    );
    await deleteTripItem(ctx.effectiveUserId, tripIdParsed.data, itemIdParsed.data);
    await removeUploadedPhotos(uploads);
    await logImpersonatedMutation({
      action: "tripItem.delete",
      entityTable: "trip_items",
      entityId: itemIdParsed.data,
    });
    revalidateTrip(tripIdParsed.data, { dashboard: true });
    return { success: true };
  });
}

// ---------- photos ----------

export async function addTripPhotoAction(
  tripId: string,
  input: TripPhotoInput
): Promise<ActionResult<TripPhoto>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = tripPhotoSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    // An upload sits under its uploader's own folder; any other path would
    // later be handed to storage.remove as if it were this trip's file.
    const owners = [ctx.realUser.id, ctx.effectiveUserId];
    const path = parsed.data.storagePath;
    if (path && !owners.some((id) => path.startsWith(`${id}/`))) {
      return { success: false, error: "Invalid input" };
    }
    const row = await addTripPhoto(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripPhoto.create",
      entityTable: "trip_photos",
      entityId: row.id,
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true, data: row };
  });
}

export async function deleteTripPhotoAction(
  tripId: string,
  photoId: string
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const tripIdParsed = idSchema.safeParse(tripId);
    const photoIdParsed = idSchema.safeParse(photoId);
    if (!tripIdParsed.success || !photoIdParsed.success) {
      return { success: false, error: "Invalid id" };
    }
    const removed = await deleteTripPhoto(
      ctx.effectiveUserId,
      tripIdParsed.data,
      photoIdParsed.data
    );

    if (removed?.source === "upload" && removed.storagePath) {
      await removeUploadedPhotos([removed.storagePath]);
    }

    await logImpersonatedMutation({
      action: "tripPhoto.delete",
      entityTable: "trip_photos",
      entityId: photoIdParsed.data,
    });
    revalidateTrip(tripIdParsed.data, { dashboard: false });
    return { success: true };
  });
}

// ---------- shares ----------

/**
 * Remembers the itinerary message that was just copied. Nothing is
 * revalidated: the open page keeps comparing against the message before this
 * one, so the changes stay in the text while it is being sent around.
 */
export async function recordTripMessageCopyAction(input: RecordTripMessageCopyData): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = recordTripMessageCopySchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Invalid input" };
    await recordTripMessageCopy(ctx.effectiveUserId, parsed.data);
    return { success: true };
  });
}

export async function createTripShareAction(
  tripId: string,
  input: CreateTripShareInput
): Promise<ActionResult<TripShare>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = createTripShareSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return {
        success: false,
        error: parsed.success ? "Invalid input" : parsed.error.issues[0].message,
      };
    }
    const row = await createTripShare(ctx.effectiveUserId, idParsed.data, parsed.data);
    await logImpersonatedMutation({
      action: "tripShare.create",
      entityTable: "trip_shares",
      entityId: row.id,
      metadata: {
        inviteeEmail: parsed.data.inviteeEmail ?? null,
        // Which traveller a link exposes is the interesting half of an audit
        // entry about creating one.
        memberId: parsed.data.memberId ?? null,
        showPrices: row.showPrices,
        expiresAt: row.expiresAt ?? null,
      },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true, data: row };
  });
}

/** Moves when a link stops working; an expired link comes back with it. */
export async function updateTripShareExpiryAction(
  tripId: string,
  input: UpdateTripShareExpiryInput
): Promise<ActionResult<TripShare>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = updateTripShareExpirySchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return {
        success: false,
        error: parsed.success ? "Invalid input" : parsed.error.issues[0].message,
      };
    }
    const row = await updateTripShareExpiry(ctx.effectiveUserId, idParsed.data, parsed.data);
    if (!row) {
      return { success: false, error: "That link was revoked or no longer exists" };
    }
    await logImpersonatedMutation({
      action: "tripShare.updateExpiry",
      entityTable: "trip_shares",
      entityId: row.id,
      metadata: { expiresAt: row.expiresAt },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true, data: row };
  });
}

export async function revokeTripShareAction(
  tripId: string,
  shareId: string
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const tripIdParsed = idSchema.safeParse(tripId);
    const shareIdParsed = idSchema.safeParse(shareId);
    if (!tripIdParsed.success || !shareIdParsed.success) {
      return { success: false, error: "Invalid id" };
    }
    await revokeTripShare(ctx.effectiveUserId, tripIdParsed.data, shareIdParsed.data);
    await logImpersonatedMutation({
      action: "tripShare.revoke",
      entityTable: "trip_shares",
      entityId: shareIdParsed.data,
    });
    revalidateTrip(tripIdParsed.data, { dashboard: false });
    return { success: true };
  });
}

export async function deleteTripShareAction(
  tripId: string,
  shareId: string
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const tripIdParsed = idSchema.safeParse(tripId);
    const shareIdParsed = idSchema.safeParse(shareId);
    if (!tripIdParsed.success || !shareIdParsed.success) {
      return { success: false, error: "Invalid id" };
    }
    await deleteTripShare(ctx.effectiveUserId, tripIdParsed.data, shareIdParsed.data);
    await logImpersonatedMutation({
      action: "tripShare.delete",
      entityTable: "trip_shares",
      entityId: shareIdParsed.data,
    });
    revalidateTrip(tripIdParsed.data, { dashboard: false });
    return { success: true };
  });
}

/**
 * Replace a cruise's day-by-day itinerary.
 *
 * The whole list at once: an itinerary is pasted and corrected as a block, and
 * a per-row action would leave it half-saved the moment one row failed.
 */
export async function setTripItemStopsAction(
  tripId: string,
  input: SetItemStopsData
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = setItemStopsSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return {
        success: false,
        error: parsed.success ? "Invalid trip" : parsed.error.issues[0].message,
      };
    }

    await setTripItemStops(
      ctx.effectiveUserId,
      idParsed.data,
      parsed.data.itemId,
      parsed.data.stops
    );
    await logImpersonatedMutation({
      action: "tripItemStops.set",
      entityTable: "trip_item_stops",
      entityId: parsed.data.itemId,
      after: { count: parsed.data.stops.length },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true };
  });
}

/** Replace a trip's traveller list. */
export async function setTripMembersAction(
  tripId: string,
  input: SetTripMembersData
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = setTripMembersSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return {
        success: false,
        error: parsed.success ? "Invalid trip" : parsed.error.issues[0].message,
      };
    }

    await setTripMembers(ctx.effectiveUserId, idParsed.data, parsed.data.members);
    await logImpersonatedMutation({
      action: "tripMembers.set",
      entityTable: "trip_members",
      entityId: idParsed.data,
      after: { count: parsed.data.members.length },
    });
    revalidateTrip(idParsed.data, { dashboard: true });
    return { success: true };
  });
}

// ---------- contributions ----------

const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

/** Today's rate between two currencies, to start the rate field from. */
export async function suggestExchangeRateAction(
  from: string,
  to: string
): Promise<ActionResult<{ rate: number | null }>> {
  return safe("travel", async () => {
    await requireModuleContext("travel");
    const parsed = z.tuple([currencyCodeSchema, currencyCodeSchema]).safeParse([from, to]);
    if (!parsed.success) return { success: false, error: "Invalid input" };
    return { success: true, data: { rate: await lookUpExchangeRate(parsed.data[0], parsed.data[1]) } };
  });
}

export async function addTripContributionAction(
  tripId: string,
  input: TripContributionData
): Promise<ActionResult<TripContribution>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = tripContributionSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const row = await addTripContribution(
      ctx.effectiveUserId,
      idParsed.data,
      parsed.data,
      await getRequestTodayIso()
    );
    await logImpersonatedMutation({
      action: "tripContribution.create",
      entityTable: "trip_contributions",
      entityId: row.id,
      metadata: { memberId: parsed.data.memberId, amount: parsed.data.amount },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true, data: row };
  });
}

export async function updateTripContributionAction(
  tripId: string,
  input: UpdateTripContributionData
): Promise<ActionResult<TripContribution>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const idParsed = idSchema.safeParse(tripId);
    const parsed = updateTripContributionSchema.safeParse(input);
    if (!idParsed.success || !parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    const row = await updateTripContribution(
      ctx.effectiveUserId,
      idParsed.data,
      parsed.data
    );
    await logImpersonatedMutation({
      action: "tripContribution.update",
      entityTable: "trip_contributions",
      entityId: row.id,
      metadata: { amount: parsed.data.amount },
    });
    revalidateTrip(idParsed.data, { dashboard: false });
    return { success: true, data: row };
  });
}

export async function deleteTripContributionAction(
  tripId: string,
  contributionId: string
): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const ids = tripChildIdsSchema.safeParse({ tripId, childId: contributionId });
    if (!ids.success) {
      return { success: false, error: "Invalid input" };
    }
    await deleteTripContribution(ctx.effectiveUserId, ids.data.tripId, ids.data.childId);
    await logImpersonatedMutation({
      action: "tripContribution.delete",
      entityTable: "trip_contributions",
      entityId: ids.data.childId,
    });
    revalidateTrip(ids.data.tripId, { dashboard: false });
    return { success: true };
  });
}

/**
 * The reader's trips placed on the world, read when the Map view is opened. A
 * read, but an action: placing them is work the list and the calendar never
 * need. It takes no input — whose trips, and which day is today, are the
 * session's and the request's to say.
 */
export async function getTravelMapAction(): Promise<ActionResult<TravelMap>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    return { success: true, data: await getTravelMap(ctx.effectiveUserId, await getRequestTodayIso()) };
  });
}

/**
 * Where the map would put a place as it is being typed, and what the
 * half-typed name could be, so the form can offer "Kyoto, Japan" and say
 * "Japan" back before anything is saved. A read; an unknown place is two
 * empty lists, not an error.
 */
export async function findVisitPlacesAction(
  text: string,
  suggest = true
): Promise<ActionResult<{ found: VisitPlace[]; suggestions: PlaceSuggestion[] }>> {
  return safe("travel", async () => {
    await requireModuleContext("travel");
    const place = visitPlaceSchema.safeParse(text);
    if (!place.success) return { success: true, data: { found: [], suggestions: [] } };
    const [found, suggestions] = await Promise.all([
      findVisitPlaces(place.data),
      suggest === false ? [] : suggestVisitPlaces(place.data),
    ]);
    return { success: true, data: { found, suggestions } };
  });
}

/** Logs a place the user has been, outside any trip, for the map to show. */
export async function logVisitAction(input: LogVisitInput): Promise<ActionResult<VisitPlace[]>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = logVisitSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const result = await logVisit(ctx.effectiveUserId, parsed.data, await getRequestTodayIso());
    if ("error" in result) return { success: false, error: result.error };
    await logImpersonatedMutation({ action: "tripVisit.create", entityTable: "trip_visits" });
    revalidatePath(TRIP_LIST_PATH);
    return { success: true, data: result.places };
  });
}

export async function deleteVisitAction(visitId: string): Promise<ActionResult> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const id = idSchema.safeParse(visitId);
    if (!id.success) return { success: false, error: "Invalid input" };
    await deleteVisit(ctx.effectiveUserId, id.data);
    await logImpersonatedMutation({ action: "tripVisit.delete", entityTable: "trip_visits", entityId: id.data });
    revalidatePath(TRIP_LIST_PATH);
    return { success: true };
  });
}
