import "server-only";

import type { Team } from "@/types/sports";

// Knockout fixtures whose participants are not decided yet (e.g. World Cup
// quarter-finals while the round of 16 is in play) come back with every team
// field null.
export type FdTeam = {
  id: number | null;
  name: string | null;
  shortName?: string | null;
  tla?: string | null;
  crest?: string | null;
};

type FdGoals = { home: number | null; away: number | null };

export type FdScore = {
  fullTime: FdGoals;
  halfTime?: FdGoals;
  regularTime?: FdGoals;
  extraTime?: FdGoals;
  /** "REGULAR" | "EXTRA_TIME" | "PENALTY_SHOOTOUT" — how the match was decided. */
  duration?: "REGULAR" | "EXTRA_TIME" | "PENALTY_SHOOTOUT";
  penalties?: FdGoals | null;
};

export type FdMatch = {
  id: number;
  utcDate: string;
  status:
    | "SCHEDULED"
    | "TIMED"
    | "IN_PLAY"
    | "PAUSED"
    | "EXTRA_TIME"
    | "PENALTY_SHOOTOUT"
    | "FINISHED"
    | "AWARDED"
    | "POSTPONED"
    | "CANCELLED"
    | "SUSPENDED";
  matchday: number | null;
  stage?: string;
  group?: string | null;
  score: FdScore;
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  /** On a club's own list (`/teams/{id}/matches`), which of its competitions this is: "PD", "CL". */
  competition?: { code?: string };
};

export const LEAGUE_STAGES = new Set([
  "LEAGUE_STAGE",
  "GROUP_STAGE",
  "REGULAR_SEASON",
]);

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function teamFromFd(team: FdTeam | null | undefined): Team | null {
  const name = team?.name;
  if (!name) return null;
  const shortName = team.shortName ?? name;
  const code = team.tla ?? shortName.slice(0, 3).toUpperCase();
  return {
    id: slugify(shortName),
    name,
    shortName,
    code,
    logoUrl: team.crest ?? undefined,
    primaryColor: undefined,
  };
}

/** Played to its end, or settled at the desk (a forfeit is AWARDED, its score the ruling's). */
export const isOver = (status: FdMatch["status"]): boolean => status === "FINISHED" || status === "AWARDED";

type Goals = {
  home: number | null;
  away: number | null;
  penalties?: { home: number; away: number };
};

/**
 * The match score, with a shoot-out carried beside it rather than inside it.
 *
 * football-data folds the penalties into `fullTime`: Germany 1–1 Paraguay,
 * 3–4 on penalties, arrives as 4–5. `regularTime + extraTime` is the score the
 * match actually finished on.
 */
export function goalsOf(score: FdScore | undefined): Goals {
  if (!score?.fullTime) return { home: null, away: null };
  const { home, away } = score.fullTime;
  const pens = score.penalties;
  if (score.duration !== "PENALTY_SHOOTOUT" || pens?.home == null || pens.away == null) {
    return { home, away };
  }
  const played = score.regularTime;
  const extra = score.extraTime;
  return {
    home:
      played?.home != null
        ? played.home + (extra?.home ?? 0)
        : home === null ? null : home - pens.home,
    away:
      played?.away != null
        ? played.away + (extra?.away ?? 0)
        : away === null ? null : away - pens.away,
    penalties: { home: pens.home, away: pens.away },
  };
}
