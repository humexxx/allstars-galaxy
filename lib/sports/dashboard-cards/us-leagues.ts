import { splitSeasonLabel } from "@/lib/sports/season";
import type { DashboardSportCard, MlbData, NbaData, NflData, NhlData } from "@/types/sports";

import { groupTables, leadOrChampion, teamsById, utcClock, type CardBase, type CardClock } from "./shared";

export function nbaCard(base: CardBase, data: NbaData, clock: CardClock = utcClock()): DashboardSportCard {
  const teams = teamsById(data.teams);
  const tables = groupTables(
    data.standings,
    teams,
    (s) => s.conference,
    [
      { id: "east", label: "East" },
      { id: "west", label: "West" },
    ],
    (s) => `${s.won}–${s.lost}`
  );
  return {
    ...base,
    context: `Season ${data.season}`,
    ...leadOrChampion(data.games, data.playoffs, teams, clock),
    tables,
    note: tables.length === 0 ? nbaNote(data) : undefined,
  };
}

/** Before the opener there is no table, so who won last season takes its place. */
function nbaNote(data: NbaData): DashboardSportCard["note"] {
  if (!data.tipOff) return undefined;
  const when = { label: "Tips off", startsAt: data.tipOff };
  return data.champion
    ? { title: `${data.champion.season} champions`, text: data.champion.summary, when }
    : { title: "Standings start with the opener", when };
}

export function nflCard(base: CardBase, data: NflData, clock: CardClock = utcClock()): DashboardSportCard {
  const teams = teamsById(data.teams);
  return {
    ...base,
    context: `Season ${data.season}`,
    ...leadOrChampion(data.games, data.playoffs, teams, clock),
    tables: groupTables(
      data.standings,
      teams,
      (s) => s.conference,
      [
        { id: "afc", label: "AFC" },
        { id: "nfc", label: "NFC" },
      ],
      (s) => (s.ties > 0 ? `${s.wins}–${s.losses}–${s.ties}` : `${s.wins}–${s.losses}`)
    ),
  };
}

export function mlbCard(base: CardBase, data: MlbData, clock: CardClock = utcClock()): DashboardSportCard {
  const teams = teamsById(data.teams);
  return {
    ...base,
    context: `Season ${data.season}`,
    ...leadOrChampion(data.games, data.playoffs, teams, clock),
    tables: groupTables(
      data.standings,
      teams,
      (s) => s.league,
      [
        { id: "al", label: "American League" },
        { id: "nl", label: "National League" },
      ],
      (s) => `${s.wins}–${s.losses}`
    ),
  };
}

/** Each conference by points, the hockey table's own order. */
export function nhlCard(base: CardBase, data: NhlData, clock: CardClock = utcClock()): DashboardSportCard {
  const teams = teamsById(data.teams);
  return {
    ...base,
    context: `Season ${splitSeasonLabel(data.season)}`,
    ...leadOrChampion(data.games, data.playoffs, teams, clock),
    tables: groupTables(
      data.standings,
      teams,
      (s) => s.conference,
      [
        { id: "east", label: "Eastern" },
        { id: "west", label: "Western" },
      ],
      (s) => `${s.points} pts`
    ),
  };
}
