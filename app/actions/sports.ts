"use server";

import { refresh } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { getGameHighlights } from "@/lib/services/espn-highlights-service";
import { getTeamDetails } from "@/lib/services/espn-team-service";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  setSportCompetition,
  setSportFavorite,
  setSportTeamFilter,
} from "@/lib/services/sports-service";
import {
  gameHighlightsSchema,
  setSportCompetitionSchema,
  setSportFavoriteSchema,
  setSportTeamFilterSchema,
  teamDetailsSchema,
  type GameHighlightsData,
  type SetSportCompetitionData,
  type SetSportFavoriteData,
  type SetSportTeamFilterData,
  type TeamDetailsData,
} from "@/schemas/sports";
import type { GameHighlights, TeamDetails } from "@/types/sports";

export async function setSportFavoriteAction(
  input: SetSportFavoriteData
): Promise<ActionResult> {
  return safe("sports", async () => {
    const ctx = await requireModuleContext("sports");
    const parsed = setSportFavoriteSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    await setSportFavorite(
      ctx.effectiveUserId,
      parsed.data.sportId,
      parsed.data.isFavorite
    );
    await logImpersonatedMutation({
      action: parsed.data.isFavorite ? "sportFavorite.add" : "sportFavorite.remove",
      entityTable: "user_sports_preferences",
      metadata: { sportId: parsed.data.sportId },
    });
    // refresh(), for the reason given at the championship below: favourites
    // are an uncached row, and expiring these paths expires every provider
    // feed they read, for every user.
    refresh();
    return { success: true };
  });
}

/**
 * Sets the championship a favourite sport's dashboard card shows; null hands
 * the card back its own pick. Only the dashboard shows it: the sports page
 * takes its league from the URL.
 */
export async function setSportCompetitionAction(
  input: SetSportCompetitionData
): Promise<ActionResult> {
  return safe("sports", async () => {
    const ctx = await requireModuleContext("sports");
    const parsed = setSportCompetitionSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Unknown championship" };
    }
    const { sportId, competition } = parsed.data;
    const row = await setSportCompetition(ctx.effectiveUserId, sportId, competition);
    if (!row) {
      return { success: false, error: "Add this sport to your favorites first" };
    }
    await logImpersonatedMutation({
      action: "sportFavorite.competition",
      entityTable: "user_sports_preferences",
      entityId: row.id,
      metadata: { sportId, competition },
    });
    // refresh(), not revalidatePath: the choice is an uncached row, so a
    // re-render is all the dashboard needs. Expiring /portal would also expire
    // every provider feed it reads (the path is one of their soft tags), for
    // every user, and a reader flipping leagues would spend football-data's
    // ten calls a minute and get the sample tables.
    refresh();
    return { success: true };
  });
}

/**
 * Remembers the teams a match list on the sports page is narrowed to, so the
 * list reopens on them; an empty list goes back to every team.
 */
export async function setSportTeamFilterAction(
  input: SetSportTeamFilterData
): Promise<ActionResult> {
  return safe("sports", async () => {
    const ctx = await requireModuleContext("sports");
    const parsed = setSportTeamFilterSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid team filter" };
    }
    const { teamIds, ...list } = parsed.data;
    const row = await setSportTeamFilter(ctx.effectiveUserId, list, teamIds);
    await logImpersonatedMutation({
      action: "sportTeamFilter.set",
      entityTable: "user_sports_team_filters",
      entityId: row?.id,
      metadata: { ...list, teams: row?.teamIds.length ?? 0 },
    });
    // refresh(), as for the championship: the page re-renders with the saved
    // teams, so Back to this list reopens on them, without expiring the
    // provider feeds a revalidatePath would.
    refresh();
    return { success: true };
  });
}

/**
 * A finished game's recap and its single plays, read when its player is opened. A read,
 * but an action: the clips are not worth a request per game with the page.
 */
export async function getGameHighlightsAction(
  input: GameHighlightsData
): Promise<ActionResult<GameHighlights>> {
  return safe("sports", async () => {
    await requireModuleContext("sports");
    const parsed = gameHighlightsSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    return { success: true, data: await getGameHighlights(parsed.data) };
  });
}

/** A team's players and its games in every competition, read when its sheet opens. */
export async function getTeamDetailsAction(input: TeamDetailsData): Promise<ActionResult<TeamDetails>> {
  return safe("sports", async () => {
    await requireModuleContext("sports");
    const parsed = teamDetailsSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Invalid input" };
    }
    return { success: true, data: await getTeamDetails(parsed.data) };
  });
}
