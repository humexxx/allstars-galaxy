import { z } from "zod";

import {
  FOOTBALL_COMPETITION_IDS,
  HIGHLIGHT_FOOTBALL_LEAGUES,
  HIGHLIGHT_SPORTS,
  SPORT_COMPETITIONS,
  SPORT_IDS,
  TEAM_SHEET_FOOTBALL_LEAGUES,
} from "@/types/sports";

// Rejects unknown sport keys before they reach the service / DB.
export const sportIdSchema = z.enum(SPORT_IDS);

// Toggle payload used by the manage-favourites sheet. `isFavorite=true` upserts
// the (userId, sportId) row, `false` deletes it.
export const setSportFavoriteSchema = z.object({
  sportId: sportIdSchema,
  isFavorite: z.boolean(),
});

export type SetSportFavoriteData = z.infer<typeof setSportFavoriteSchema>;

// The championship a dashboard card shows, checked against that sport's own
// list; null hands the card back its own pick. A sport missing from
// SPORT_COMPETITIONS has nothing to choose, so any value is refused.
export const setSportCompetitionSchema = z
  .object({
    sportId: sportIdSchema,
    competition: z.string().nullable(),
  })
  .refine(
    ({ sportId, competition }) => {
      const choices = SPORT_COMPETITIONS[sportId];
      return choices !== undefined && (competition === null || choices.includes(competition));
    },
    { message: "Unknown championship", path: ["competition"] }
  );

export type SetSportCompetitionData = z.infer<typeof setSportCompetitionSchema>;

const teamIdsSchema = z.array(z.string().trim().min(1).max(64)).max(64);

// The teams a match list is narrowed to, for one list: a football league, or
// a US league's own (`TeamFilterList`). An empty list is every team.
export const setSportTeamFilterSchema = z.discriminatedUnion("sportId", [
  z.object({
    sportId: z.literal("football"),
    competition: z.enum(FOOTBALL_COMPETITION_IDS),
    teamIds: teamIdsSchema,
  }),
  z.object({
    sportId: z.literal("nba"),
    competition: z.literal("nba"),
    teamIds: teamIdsSchema,
  }),
  z.object({
    sportId: z.literal("nfl"),
    competition: z.literal("nfl"),
    teamIds: teamIdsSchema,
  }),
  z.object({
    sportId: z.literal("mlb"),
    competition: z.literal("mlb"),
    teamIds: teamIdsSchema,
  }),
  z.object({
    sportId: z.literal("nhl"),
    competition: z.literal("nhl"),
    teamIds: teamIdsSchema,
  }),
]);

export type SetSportTeamFilterData = z.infer<typeof setSportTeamFilterSchema>;

// A finished game to read the recap and plays of, by ESPN's own id: the feed
// carries it on a game whose recap is out (`Match.highlightsId`).
const highlightGameFields = {
  /** ESPN's event id, as the feed gave it (`Match.highlightsId`). */
  eventId: z.string().regex(/^\d{1,15}$/),
  kickoff: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Not a date"),
};

export const gameHighlightsSchema = z.union([
  z.object({ sport: z.enum(HIGHLIGHT_SPORTS), ...highlightGameFields }),
  z.object({ sport: z.literal("football"), league: z.enum(HIGHLIGHT_FOOTBALL_LEAGUES), ...highlightGameFields }),
]);

export type GameHighlightsData = z.infer<typeof gameHighlightsSchema>;

// A team to open the sheet of, by the id its league knows it by: a US
// league's abbreviation, or a football club's id in the league on screen. A
// club's names come along, for finding it at ESPN when the league is
// football-data's; they only ever pick between ESPN's own clubs.
const sheetTeamIdSchema = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/);
const clubNameSchema = z.string().trim().min(1).max(100).optional();

export const teamDetailsSchema = z.discriminatedUnion("sport", [
  z.object({ sport: z.literal("nba"), teamId: sheetTeamIdSchema }),
  z.object({ sport: z.literal("nfl"), teamId: sheetTeamIdSchema }),
  z.object({ sport: z.literal("mlb"), teamId: sheetTeamIdSchema }),
  z.object({ sport: z.literal("nhl"), teamId: sheetTeamIdSchema }),
  z.object({
    sport: z.literal("football"),
    league: z.enum(TEAM_SHEET_FOOTBALL_LEAGUES),
    teamId: sheetTeamIdSchema,
    name: clubNameSchema,
    shortName: clubNameSchema,
    code: z.string().trim().min(1).max(10).optional(),
  }),
]);

export type TeamDetailsData = z.infer<typeof teamDetailsSchema>;
