import "server-only";

import { espnImage } from "@/lib/sports/espn-images";
import type { Team } from "@/types/sports";
import { fetchHeader, type HeaderCompetitor, type HeaderEvent, type HeaderLeague } from "./espn-scoreboard";

const ESPN_NBA: HeaderLeague = { sport: "basketball", league: "nba" };

/**
 * The NBA labels a season by the year it starts in, so "2026" is 2026–27.
 * Before October the season under way (or just finished) is the previous one;
 * it flips on Oct 1, the day ESPN's own season starts.
 */
export function currentSeason(today: Date): number {
  return today.getUTCMonth() >= 9 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
}

export function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function shift(from: Date, days: number): Date {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/**
 * balldontlie's tip-off is a bare date at noon UTC when it has no time yet,
 * up to half a day off ESPN's; a playoff pair plays again two nights later.
 */
export const CHANNEL_MATCH_MS = 36 * 3_600_000;

/**
 * Team colours, the badge behind each logo and the whole badge for a team
 * without one.
 *
 * Without them every badge is the same grey monogram and a scoreboard reads as
 * twelve identical circles. Keyed by the abbreviation the API returns.
 *
 * Houston, Toronto, Utah and New Orleans draw their mark in the club colour
 * itself — red on red, purple on navy, navy on navy — and on that disc it
 * vanished. Theirs is white, the surface ESPN draws its logos for.
 */
export const TEAM_COLORS: Record<string, string> = {
  ATL: "#E03A3E", BOS: "#007A33", BKN: "#000000", CHA: "#1D1160",
  CHI: "#CE1141", CLE: "#860038", DAL: "#00538C", DEN: "#0E2240",
  DET: "#C8102E", GSW: "#1D428A", HOU: "#FFFFFF", IND: "#002D62",
  LAC: "#C8102E", LAL: "#552583", MEM: "#5D76A9", MIA: "#98002E",
  MIL: "#00471B", MIN: "#0C2340", NOP: "#FFFFFF", NYK: "#006BB6",
  OKC: "#007AC1", ORL: "#0077C0", PHI: "#006BB6", PHX: "#1D1160",
  POR: "#E03A3E", SAC: "#5A2D81", SAS: "#C4CED4", TOR: "#FFFFFF",
  UTA: "#FFFFFF", WAS: "#002B5C",
};

/** Where ESPN's abbreviation is not the one balldontlie uses. */
export const ESPN_TO_BDL: Record<string, string> = {
  GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS",
};

export const BDL_TO_ESPN: Record<string, string> = Object.fromEntries(
  Object.entries(ESPN_TO_BDL).map(([espn, bdl]) => [bdl, espn])
);

/**
 * ESPN's logo for a team, by balldontlie's abbreviation — for the games and
 * the table alike.
 *
 * balldontlie serves no logos. ESPN's files are named after ESPN's own
 * abbreviation, so the six teams it spells its own way ("gs", "no", "ny",
 * "sa", "utah", "wsh") go through `BDL_TO_ESPN`; they are the very files
 * ESPN's standings carry, and all thirty answer. Only for a team in
 * `TEAM_COLORS`: for anybody else, an exhibition side, the guess would 404.
 */
export function logoFor(code: string): string | undefined {
  if (!TEAM_COLORS[code]) return undefined;
  const slug = (BDL_TO_ESPN[code] ?? code).toLowerCase();
  return espnImage(`https://a.espncdn.com/i/teamlogos/nba/500/${slug}.png`);
}

/** The scores bar's side, with what only the NBA's postseason carries. */
export type EspnHeaderCompetitor = HeaderCompetitor & {
  /** This team's series record once the game is over, "3-1". */
  seriesRecord?: string;
  recordStats?: { playoffSeed?: { value?: number } };
};

/**
 * `seasonType` "5" is the play-in; `note` reads "East 1st Round - Game 1",
 * "West Semifinals - Game 4", "NBA Finals - Game 7".
 */
export type EspnHeaderEvent = Omit<HeaderEvent, "competitors"> & { competitors?: EspnHeaderCompetitor[] };

export async function fetchNbaHeader(from: string, to: string): Promise<EspnHeaderEvent[]> {
  return fetchHeader(ESPN_NBA, from, to);
}

/** A side of ESPN's scoreboard as a team, by balldontlie's abbreviation. */
export function headerTeam(c: EspnHeaderCompetitor | undefined, code: string): Team {
  return {
    id: code,
    name: c?.displayName ?? code,
    shortName: c?.name ?? code,
    code,
    logoUrl: logoFor(code),
    primaryColor: TEAM_COLORS[code],
  };
}

/** An undecided slot comes back as a "TBD" team. */
export function playoffTeamId(c: EspnHeaderCompetitor | undefined): string | null {
  const code = c?.abbreviation;
  if (!code || code === "TBD") return null;
  return ESPN_TO_BDL[code] ?? code;
}
