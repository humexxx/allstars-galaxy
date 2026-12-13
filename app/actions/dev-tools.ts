"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { requireAdminCached } from "@/lib/services/auth-server";
import { createDailyFinanceSnapshots } from "@/lib/services/finance-snapshot-service";
import { createDailySnapshots } from "@/lib/services/snapshot-service";
import { canUseAssistant } from "@/lib/ai/assistant/access";
import { requireModuleContext } from "@/lib/services/module-access-service";
import { previewTravelChanges, TravelChangeError } from "@/lib/services/travel-assistant-service";
import { getTripWithRelations } from "@/lib/services/travel-service";
import { emulatedChangeSet, emulatedNewTrip } from "@/lib/travel/assistant/emulate";
import { getRequestTodayIso } from "@/lib/utils/request-today";
import { idSchema } from "@/schemas/common";
import { travelChangeSetSchema, type TravelChangeSetInput } from "@/schemas/travel-assistant";
import type { TravelProposal } from "@/types/travel-assistant";

type RunDailySnapshotsResult = {
  finance: { created: number; total: number; failed: number };
  portfolio: { created: number; total: number };
};

/**
 * Dev/testing helper: run the same daily snapshot job the midnight cron runs
 * (finance plans + portfolios) on demand, so snapshot creation can be verified
 * without waiting for the schedule. Admin-only — the dev drawer that surfaces
 * it is dev-only, but the action itself is callable, so it's gated server-side.
 *
 * Note: finance snapshots are idempotent per calendar day (a system_cron row
 * already written today is skipped), so a second run the same day reports 0
 * created for finance — that's expected, not a failure.
 */
export async function runDailySnapshotsAction(): Promise<
  ActionResult<RunDailySnapshotsResult>
> {
  return safe("dev-tools:run-daily-snapshots", async () => {
    await requireAdminCached();

    const today = new Date();
    const finance = await createDailyFinanceSnapshots(today);
    const portfolio = await createDailySnapshots();

    // The per-plan errors carry plan ids and raw Postgres text: they belong in
    // the server log, and the browser gets only how many failed.
    if (finance.errors.length > 0) {
      console.error("[dev-tools:run-daily-snapshots] finance errors:", finance.errors);
    }

    revalidatePath("/portal/finance/portfolio");
    revalidatePath("/portal/finance/plans", "layout");

    return {
      success: true,
      message: `Finance ${finance.snapshotsCreated}/${finance.totalPlans} · Portfolio ${portfolio.snapshotsCreated}/${portfolio.totalPortfolios}`,
      data: {
        finance: {
          created: finance.snapshotsCreated,
          total: finance.totalPlans,
          failed: finance.errors.length,
        },
        portfolio: {
          created: portfolio.snapshotsCreated,
          total: portfolio.totalPortfolios,
        },
      },
    };
  });
}

/**
 * Dev/testing helper: a travel proposal as the assistant would make it, built
 * without a message to the model, so the way a proposal lands on the page and
 * settles can be watched on demand. On a trip it changes that trip's own rows;
 * with no trip (the list) it creates one from nothing. It only previews (the
 * same rolled-back transaction the assistant's tool runs); nothing is saved
 * until the proposal is applied. Refused in production, and to an account
 * without the assistant.
 */
export async function emulateTravelProposalAction(tripId: string | null): Promise<ActionResult<TravelProposal>> {
  return safe("dev-tools:emulate-travel-proposal", async () => {
    const ctx = await requireModuleContext("travel");
    if (process.env.NODE_ENV === "production" || !(await canUseAssistant(ctx))) {
      return { success: false, error: "Not available here" };
    }
    const today = await getRequestTodayIso();
    let set: TravelChangeSetInput;
    if (tripId === null) {
      set = emulatedNewTrip(today);
    } else {
      const id = idSchema.safeParse(tripId);
      if (!id.success) return { success: false, error: "Open a trip first" };
      const trip = await getTripWithRelations(id.data, ctx.effectiveUserId);
      if (!trip) return { success: false, error: "Trip not found" };
      set = emulatedChangeSet(trip);
    }
    try {
      const { lines, previews } = await previewTravelChanges(
        ctx.effectiveUserId,
        travelChangeSetSchema.parse(set),
        today
      );
      return { success: true, data: { id: `emulated-${crypto.randomUUID()}`, set, lines, previews } };
    } catch (err) {
      if (err instanceof TravelChangeError) return { success: false, error: err.message };
      throw err;
    }
  });
}
