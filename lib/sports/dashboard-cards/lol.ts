import { formatDay, formatShortDay } from "@/lib/utils/date";
import type {
  DashboardBracket,
  DashboardCompetitions,
  DashboardMatch,
  DashboardSportCard,
  DashboardSwiss,
  DashboardTable,
  DashboardTeam,
  LolChampion,
  LolData,
  LolMatch,
  LolRegion,
  LolSplit,
  SwissStage,
  Team,
} from "@/types/sports";

import {
  CARD_ROWS,
  JUST_FINISHED_MS,
  leadGames,
  side,
  teamBracket,
  teamRow,
  teamsById,
  utcClock,
  type CardBase,
  type CardClock,
} from "./shared";

export const LOL_LEAGUE: Record<LolRegion, string> = {
  worlds: "Worlds",
  msi: "MSI",
  "first-stand": "First Stand",
  ewc: "Esports World Cup",
  lec: "LEC",
  lcs: "LCS",
  lck: "LCK",
  lpl: "LPL",
  lcp: "LCP",
  cblol: "CBLOL",
};

const LOL_AUTOMATIC = "Follow what's on";

/**
 * The split the card is set to, or with none chosen (or one no longer in the
 * feed) the first the feed lists: the international event while it leads,
 * else the split on now.
 */
export function lolCard(
  base: CardBase,
  data: LolData,
  region: LolRegion | null = null,
  clock: CardClock = utcClock()
): DashboardSportCard {
  const chosen = region ? data.splits.find((s) => s.region === region) : undefined;
  const competitions: DashboardCompetitions = {
    value: chosen ? chosen.region : null,
    automatic: LOL_AUTOMATIC,
    options: data.splits.map((s) => ({ id: s.region, label: lolOptionLabel(data, s) })),
    waiting: region && !chosen ? { id: region, label: LOL_LEAGUE[region] } : undefined,
  };
  return { ...lolSplitCard(base, data, chosen ?? data.splits[0], clock), competitions };
}

/** Won, and every game played: nothing more comes from this split. */
function lolSplitOver(split: LolSplit): boolean {
  return (
    split.champion !== undefined &&
    !split.matches.some((m) => m.status !== "ft" && m.status !== "postponed" && m.status !== "cancelled")
  );
}

/**
 * A league in the picker: its split, or once that is over and the next is
 * announced, the one to wait for. "LEC Split 3" in December was last season.
 */
function lolOptionLabel(data: LolData, split: LolSplit): string {
  if (split.international || !lolSplitOver(split)) return split.name;
  const next = data.upcoming?.find((u) => u.region === split.region);
  return next ? `${next.name} · from ${formatShortDay(next.startDate)}` : split.name;
}

function lolSplitCard(base: CardBase, data: LolData, split: LolSplit | undefined, clock: CardClock): DashboardSportCard {
  if (!split) return { ...base, context: "No event on", matches: [], tables: [] };
  const teams = teamsById(split.teams);
  // A league whose split is won and has nothing left to play gets the same
  // card: three months of its September results said nothing about January.
  if (split.champion && (split.international || lolSplitOver(split))) {
    return lolOffSeasonCard(base, data, { ...split, champion: split.champion }, teams, clock);
  }
  const lead = leadGames(
    split.matches.filter((m) => m.status !== "postponed" && m.status !== "cancelled").map((m) => lolCardMatch(m, teams)),
    clock
  );
  const swiss = lolSwiss(split, teams);
  return {
    ...base,
    context: lolContext(split, focusOf([lead.featured, ...(lead.following ?? [])].filter((m) => m !== undefined))),
    ...lead,
    matches: [],
    tables: swiss ? [] : lolTables(split, teams),
    swiss,
    // Once the knockouts are down to a card's size, while they are played.
    bracket: swiss ? undefined : lolBracket(split, teams),
  };
}

/** The game that says where an event stands: what is live, else what is next, else the latest. */
function focusOf(games: DashboardMatch[]): DashboardMatch | undefined {
  return games.find((g) => g.status === "live") ?? games.find((g) => g.status === "upcoming") ?? games.at(-1);
}

/** "Worlds 2026 · Swiss": the split and the stage its focus is in. */
function lolContext(split: LolSplit, featured: DashboardMatch | undefined): string {
  return featured?.label ? `${split.name} · ${featured.label.split(" · ")[0]}` : split.name;
}

function lolTables(split: LolSplit, teams: Map<string, Team>): DashboardTable[] {
  if (split.standings.length === 0) return [];
  return [
    {
      id: "standings",
      label: "Standings",
      rows: split.standings
        .slice(0, CARD_ROWS)
        .map((s) => teamRow(s.position, teams.get(s.teamId), s.teamId, `${s.wins}–${s.losses}`)),
    },
  ];
}

/**
 * Where the Swiss stage stands, only while it is played: through the
 * knockouts it was a stale picture under "Finals". Those through and those
 * out each take one row, whatever their record, so it never runs past four.
 */
export function lolSwiss(split: LolSplit, teams: Map<string, Team>): DashboardSwiss | undefined {
  const stage = split.swiss;
  if (!stage || swissFinished(stage)) return undefined;
  const records = swissRecords(stage);
  if (records.length === 0) return undefined;
  const team = (id: string): DashboardTeam => {
    const { name, image, code, color } = teamRow(0, teams.get(id), id, "");
    return { name, image, code, color };
  };
  const through = records.filter((r) => r.wins >= stage.winsToAdvance);
  const out = records.filter((r) => r.losses >= stage.lossesToExit);
  const playing = records.filter((r) => r.wins < stage.winsToAdvance && r.losses < stage.lossesToExit);
  const byRecord = new Map<string, typeof playing>();
  for (const r of playing) {
    const key = `${r.wins}–${r.losses}`;
    byRecord.set(key, [...(byRecord.get(key) ?? []), r]);
  }
  const pools: DashboardSwiss["pools"] = [
    ...(through.length > 0 ? [{ label: "Through", outcome: "through" as const, teams: through.map((r) => team(r.teamId)) }] : []),
    ...[...byRecord].map(([label, rs]) => ({ label, teams: rs.map((r) => team(r.teamId)) })),
    ...(out.length > 0 ? [{ label: "Out", outcome: "out" as const, teams: out.map((r) => team(r.teamId)) }] : []),
  ];
  return { pools };
}

/** Every record that ends the stage is full: nobody is left to play. */
function swissFinished(stage: SwissStage): boolean {
  return stage.exits.length > 0 && stage.exits.every((exit) => exit.teamIds.length >= exit.slots);
}

/**
 * After an international final, until the next split starts: the event with
 * its champion and the final's score, the way a padel or tennis card leads
 * with the tournament just won — the knockouts are a week old by then and
 * live on the event's own page. Under it, what comes next, then the season's
 * champions.
 */
function lolOffSeasonCard(
  base: CardBase,
  data: LolData,
  event: LolSplit & { champion: LolChampion },
  teams: Map<string, Team>,
  clock: CardClock
): DashboardSportCard {
  const { final, teamId } = event.champion;
  const beatenId = final.homeTeamId === teamId ? final.awayTeamId : final.homeTeamId;
  const games = [final.homeScore, final.awayScore].filter((n) => n != null).sort((x, y) => y - x);
  const round = (event.playoffs ?? []).find((r) => r.matches.some((m) => m.id === final.id))?.label;
  const recent = final.date !== undefined && clock.now - new Date(final.date).getTime() < JUST_FINISHED_MS;
  const comingUp = lolComingUp(data, event.international ? undefined : event.region);
  const bracket = lolBracket(event, teams);
  // The bracket says who won and how; the champions' list stands in only for an event with none.
  const champions = bracket ? null : lolChampionsTable(data, event);
  return {
    ...base,
    context: round ? `${event.name} · ${round}` : event.name,
    event: {
      name: event.name,
      detail: [round, final.bestOf && `BO${final.bestOf}`, final.date && formatDay(final.date, clock.timeZone)]
        .filter(Boolean)
        .join(" · "),
      status: "completed",
      label: recent ? undefined : "Latest event",
      winner: teams.get(teamId)?.shortName ?? teamId,
      winnerFace: teams.get(teamId),
      // The code, not the name: "def. Gen.G Esports 3–1" lost its score on a phone.
      runnerUp: beatenId ? (teams.get(beatenId)?.code ?? beatenId) : undefined,
      score: games.length === 2 ? `${games[0]}–${games[1]}` : undefined,
    },
    matches: [],
    // A league keeps its final table under what comes next.
    tables: event.international
      ? [comingUp, champions].filter((t) => t !== null)
      : [comingUp, ...lolTables(event, teams)].filter((t) => t !== null),
    bracket,
  };
}

/**
 * An event's knockouts for its card: the last rounds, each tie with both
 * sides drawn. A double elimination's lower half is left to the event's own
 * page — a column a round has no room for two trees.
 */
function lolBracket(event: LolSplit, teams: Map<string, Team>): DashboardBracket | undefined {
  return teamBracket(`${event.name} bracket`, event.playoffs, teams);
}

/** Each league's next tournament and the day it starts, soonest first. */
function lolComingUp(data: LolData, first?: LolRegion): DashboardTable | null {
  const all = data.upcoming ?? [];
  // A league's own next tournament leads its card, then the rest by date.
  const next = [...all.filter((u) => u.region === first), ...all.filter((u) => u.region !== first)].slice(
    0,
    CARD_ROWS
  );
  if (next.length === 0) return null;
  return {
    id: "coming-up",
    label: "Coming up",
    unranked: true,
    rows: next.map((u, i) => ({ position: i + 1, name: u.name, flagEmoji: "🗓️", value: formatDay(u.startDate) })),
  };
}

/**
 * The event's champion, then each region's from the same season, in the
 * feed's order. Each is the winner of its round named "Finals" (`findChampion`
 * in the Lolesports service).
 *
 * Only Worlds closes a season. After MSI or First Stand the regions' winners
 * are those of the split before it, which are not the year's champions.
 */
function lolChampionsTable(data: LolData, event: LolSplit): DashboardTable | null {
  const winners = data.splits.flatMap((s) =>
    s.champion && (s.region === event.region || (!s.international && s.season === event.season))
      ? [{ split: s, teamId: s.champion.teamId }]
      : []
  );
  if (winners.length === 0) return null;
  return {
    id: "champions",
    label: event.region === "worlds" ? `${event.season} champions` : "Latest champions",
    unranked: true,
    rows: winners.map(({ split, teamId }, i) =>
      teamRow(i + 1, split.teams.find((t) => t.id === teamId), teamId, LOL_LEAGUE[split.region])
    ),
  };
}

/**
 * Each team's Swiss record so far, best first. Empty until a match has been
 * decided: sixteen teams on 0–0 is not a table.
 */
export function swissRecords(stage: SwissStage): { teamId: string; wins: number; losses: number }[] {
  const records = new Map<string, { wins: number; losses: number }>();
  let decided = 0;
  for (const match of stage.rounds.flat().flatMap((pool) => pool.matches)) {
    for (const id of [match.homeTeamId, match.awayTeamId]) {
      if (id && !records.has(id)) records.set(id, { wins: 0, losses: 0 });
    }
    // A live best-of-three already names its leader as the winner; only a
    // finished series moves a record.
    if (match.status !== "ft" || !match.winnerTeamId || !match.homeTeamId || !match.awayTeamId) {
      continue;
    }
    decided++;
    const loser = match.winnerTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId;
    records.get(match.winnerTeamId)!.wins++;
    records.get(loser)!.losses++;
  }
  if (decided === 0) return [];
  return [...records.entries()]
    .map(([teamId, r]) => ({ teamId, ...r }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses);
}

function lolCardMatch(match: LolMatch, teams: Map<string, Team>): DashboardMatch {
  const decided = match.status === "ft" && match.homeScore !== null && match.awayScore !== null;
  return {
    id: match.id,
    home: side(
      teams.get(match.homeTeamId),
      match.homeTeamId,
      match.status === "scheduled" ? null : match.homeScore,
      decided && match.homeScore! > match.awayScore!
    ),
    away: side(
      teams.get(match.awayTeamId),
      match.awayTeamId,
      match.status === "scheduled" ? null : match.awayScore,
      decided && match.awayScore! > match.homeScore!
    ),
    status: match.status === "live" ? "live" : match.status === "scheduled" ? "upcoming" : "result",
    startsAt: match.date,
    label: match.stageLabel ? `${match.stageLabel} · BO${match.bestOf}` : `BO${match.bestOf}`,
  };
}
