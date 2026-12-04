"use server";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { getLolSplit } from "@/lib/services/lolesports-service";
import { requireModuleContext } from "@/lib/services/module-access-service";
import { lolSplitSchema, type LolSplitData } from "@/schemas/lol";
import type { LolSplit } from "@/types/sports";

/**
 * Another of a league's splits this season, for the view to move to from
 * inside the league: the feed carries only each league's latest. Gated on
 * the sports module, as the other on-demand reads are.
 */
export async function getLolSplitAction(input: LolSplitData): Promise<ActionResult<LolSplit>> {
  return safe("sports", async () => {
    await requireModuleContext("sports");
    const parsed = lolSplitSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Split not found" };
    const split = await getLolSplit(parsed.data.region, parsed.data.tournamentId);
    if (!split) return { success: false, error: "The split could not be loaded" };
    return { success: true, data: split };
  });
}
