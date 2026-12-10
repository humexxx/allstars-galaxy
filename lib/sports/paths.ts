import type { RacquetSport, SportId } from "@/types/sports";

/** The sports hub; every page of the module sits under it. */
export const SPORTS_PATH = "/portal/entertainment/sports";

/** A sport in the hub, on a competition (`?league=`) and a tab (`?tab=`) when given. */
export function sportPath(sport: SportId, view: { league?: string; tab?: string } = {}): string {
  const query = new URLSearchParams({ sport });
  if (view.league) query.set("league", view.league);
  if (view.tab) query.set("tab", view.tab);
  return `${SPORTS_PATH}?${query}`;
}

/** A padel or tennis tournament's own page, by the id its feed knows it by. */
export function tournamentPath(sport: RacquetSport, tournamentId: string, tab?: string): string {
  return `${SPORTS_PATH}/${sport}/${encodeURIComponent(tournamentId)}${tab ? `?tab=${tab}` : ""}`;
}

export function f1RacePath(round: number, tab?: string): string {
  return `${SPORTS_PATH}/f1/${round}${tab ? `?tab=${tab}` : ""}`;
}

/** The redesigned hub, beside the one it may replace. */
export const ARENA_PATH = `${SPORTS_PATH}/v2`;

/** A sport in the redesigned hub: its competition (`?league=`) and section (`?view=`). */
export function arenaSportPath(sport: SportId, at: { league?: string; view?: string } = {}): string {
  const query = new URLSearchParams();
  if (at.league) query.set("league", at.league);
  if (at.view) query.set("view", at.view);
  const search = query.toString();
  return `${ARENA_PATH}/${sport}${search ? `?${search}` : ""}`;
}

/** A team's own page: its games, its squad, its news. */
export function arenaTeamPath(
  sport: SportId,
  teamId: string,
  at: { league?: string; view?: string } = {}
): string {
  const query = new URLSearchParams();
  if (at.league) query.set("league", at.league);
  if (at.view) query.set("view", at.view);
  const search = query.toString();
  return `${ARENA_PATH}/${sport}/teams/${encodeURIComponent(teamId)}${search ? `?${search}` : ""}`;
}

/** A race's page in the redesigned hub, on a section (`?view=`) when given. */
export function arenaRacePath(round: number, view?: string): string {
  return `${ARENA_PATH}/f1/races/${round}${view ? `?view=${view}` : ""}`;
}

/** A padel or tennis tournament's page in the redesigned hub. */
export function arenaTournamentPath(sport: RacquetSport, tournamentId: string, view?: string): string {
  return `${ARENA_PATH}/${sport}/tournaments/${encodeURIComponent(tournamentId)}${view ? `?view=${view}` : ""}`;
}
