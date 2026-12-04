"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { getBaseUrl } from "@/lib/env";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  createTripShareBundle,
  getTripsForSharing,
  listTripShareBundles,
  revokeTripShareBundle,
} from "@/lib/services/trip-share-bundle-service";
import {
  createTripShareBundleSchema,
  shareTokenSchema,
  tripIdsSchema,
  type CreateTripShareBundleInput,
} from "@/schemas/travel";
import type { TripShareBundle, TripWithRelations } from "@/types/travel";

const TRIP_LIST_PATH = "/portal/entertainment/travel-planner";

export type TripsToShare = {
  trips: TripWithRelations[];
  /** The links for several trips that still open, so one made earlier can be copied or ended. */
  bundles: TripShareBundle[];
  baseUrl: string;
};

/** What the several-trips share dialog works from, read when it opens. */
export async function getTripsToShareAction(tripIds: string[]): Promise<ActionResult<TripsToShare>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = tripIdsSchema.safeParse(tripIds);
    if (!parsed.success) return { success: false, error: "Invalid input" };
    const [trips, bundles] = await Promise.all([
      getTripsForSharing(ctx.effectiveUserId, parsed.data),
      listTripShareBundles(ctx.effectiveUserId),
    ]);
    return { success: true, data: { trips, bundles, baseUrl: getBaseUrl() } };
  });
}

export async function createTripShareBundleAction(
  input: CreateTripShareBundleInput
): Promise<ActionResult<{ token: string; bundles: TripShareBundle[] }>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = createTripShareBundleSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const { token, shares } = await createTripShareBundle(ctx.effectiveUserId, parsed.data);
    await logImpersonatedMutation({
      action: "tripShare.createBundle",
      entityTable: "trip_shares",
      entityId: shares[0].id,
      metadata: {
        trips: parsed.data.trips,
        inviteeEmail: parsed.data.inviteeEmail ?? null,
        expiresAt: parsed.data.expiresAt ?? null,
      },
    });
    // Each trip's own share dialog lists the link it just gained.
    for (const share of shares) revalidatePath(`${TRIP_LIST_PATH}/${share.tripId}`);
    return { success: true, data: { token, bundles: await listTripShareBundles(ctx.effectiveUserId) } };
  });
}

export async function revokeTripShareBundleAction(token: string): Promise<ActionResult<TripShareBundle[]>> {
  return safe("travel", async () => {
    const ctx = await requireModuleContext("travel");
    const parsed = shareTokenSchema.safeParse(token);
    if (!parsed.success) return { success: false, error: "Invalid link" };
    const tripIds = await revokeTripShareBundle(ctx.effectiveUserId, parsed.data);
    if (tripIds.length > 0) {
      await logImpersonatedMutation({
        action: "tripShare.revokeBundle",
        entityTable: "trip_shares",
        entityId: tripIds[0],
        metadata: { tripIds },
      });
    }
    for (const tripId of tripIds) revalidatePath(`${TRIP_LIST_PATH}/${tripId}`);
    return { success: true, data: await listTripShareBundles(ctx.effectiveUserId) };
  });
}
