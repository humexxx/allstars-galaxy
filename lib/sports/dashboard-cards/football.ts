import type { DashboardSportCard, DashboardTable, FootballLeagueData, Standing, Team } from "@/types/sports";

import {
  CARD_ROWS,
  FINISHED,
  featuredAndFollowing,
  leadOrChampion,
  teamBracket,
  teamRow,
  teamsById,
  utcClock,
  type CardBase,
  type CardClock,
} from "./shared";

/**
 * A league's top five, or each conference's for one played in two (MLS),
 * as a toggle. A World Cup group is not a conference: twelve of them would be
 * a dozen toggles, so its card has none.
 */
export function footballCard(base: CardBase, data: FootballLeagueData, clock: CardClock = utcClock()): DashboardSportCard {
  const teams = teamsById(data.teams);
  const table = (id: string, label: string, standings: Standing[]): DashboardTable => ({
    id,
    label,
    rows: standings
      .slice(0, CARD_ROWS)
      .map((s) => teamRow(s.position, teams.get(s.teamId), s.teamId, `${s.points} pts`)),
  });
  const conferences = data.league.id === "world-cup" ? [] : (data.groups ?? []);
  const tables =
    conferences.length > 1
      ? conferences.map((g) => table(g.label.toLowerCase(), g.label, g.standings))
      : data.standings.length > 0
        ? [table("table", "Table", data.standings)]
        : [];
  return {
    ...base,
    context: data.league.name,
    ...(footballChampion(data, teams, clock) ?? featuredAndFollowing(data.matches, teams, clock)),
    tables,
    // From the quarter-finals on, beside the table (or the groups) it came out of.
    bracket: teamBracket(`${data.league.name} knockout`, data.knockout, teams),
  };
}

/**
 * A cup that is won and has nothing left to play leads with its champion, not
 * with the last five results of a tournament that ended months ago.
 */
function footballChampion(
  data: FootballLeagueData,
  teams: Map<string, Team>,
  clock: CardClock
): Pick<DashboardSportCard, "event" | "matches"> | null {
  const left = data.matches.some(
    (m) => !FINISHED.has(m.status) && m.status !== "postponed" && m.status !== "cancelled"
  );
  if (left) return null;
  const { event } = leadOrChampion([], data.knockout, teams, clock);
  if (!event) return null;
  return {
    matches: [],
    event: { ...event, name: data.league.name, detail: ["Final", event.detail].filter(Boolean).join(" · ") },
  };
}
