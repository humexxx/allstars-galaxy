import "server-only";

import type { BracketMatch, BracketRound, BracketRoundId, NbaConference, Team } from "@/types/sports";
import { headerScore } from "./espn-scoreboard";
import { headerTeam, playoffTeamId, type EspnHeaderCompetitor, type EspnHeaderEvent } from "./nba-teams";

export type NbaPlayoffs = { rounds: BracketRound[]; teams: Team[] };

const POSTSEASON = "3";
export const WINS_TO_ADVANCE = 4;

const PLAYOFF_ROUNDS: ReadonlyArray<{ id: BracketRoundId; label: string; size: number }> = [
  { id: "round-of-16", label: "First Round", size: 8 },
  { id: "quarter-final", label: "Conference Semifinals", size: 4 },
  { id: "semi-final", label: "Conference Finals", size: 2 },
  { id: "final", label: "NBA Finals", size: 1 },
];

const PLAYOFF_NOTE = /^(?:(East|West) (1st Round|Semifinals|Finals)|NBA Finals)\b/;
const ROUND_BY_NOTE: Record<string, number> = { "1st Round": 0, Semifinals: 1, Finals: 2 };

/** A conference's first round top to bottom, by its higher seed: 1v8, 4v5, 3v6, 2v7. */
const FIRST_ROUND_SLOT: Record<number, number> = { 1: 0, 4: 1, 3: 2, 2: 3 };

type PlayoffSide = {
  teamId: string | null;
  seed: number | null;
  won: boolean;
  seriesWins: number | null;
  /** This side's points in the game; null before it is played. */
  points: number | null;
};

type PlayoffGame = {
  round: number;
  conference: NbaConference | null;
  date: string;
  played: boolean;
  canceled: boolean;
  /** Home, then away. */
  sides: [PlayoffSide, PlayoffSide];
};

type Series = {
  round: number;
  conference: NbaConference | null;
  /** In the order they first appear: game one's home side first. */
  teamIds: string[];
  seeds: Map<string, number>;
  games: PlayoffGame[];
};

type Slot = {
  series?: Series;
  /** Its winner may be written into the next round before ESPN draws it. */
  trusted: boolean;
};

type Tie = {
  match: BracketMatch;
  /** Everyone in the tie, to find which later tie its winner went on to. */
  teamIds: string[];
  trusted: boolean;
};

function stageOf(note: string | undefined): Pick<PlayoffGame, "round" | "conference"> | null {
  const m = note?.match(PLAYOFF_NOTE);
  if (!m) return null;
  if (!m[1]) return { round: 3, conference: null };
  return { round: ROUND_BY_NOTE[m[2]], conference: m[1] === "East" ? "east" : "west" };
}

function sideFrom(c: EspnHeaderCompetitor | undefined): PlayoffSide {
  const seed = c?.recordStats?.playoffSeed?.value;
  const record = c?.seriesRecord?.match(/^(\d+)-\d+$/);
  return {
    teamId: playoffTeamId(c),
    seed: typeof seed === "number" && seed > 0 ? seed : null,
    won: c?.winner === true,
    seriesWins: record ? Number(record[1]) : null,
    points: headerScore(c),
  };
}

/**
 * One game per series it belongs to: a team plays one series a round, so a
 * game joins whichever series of its round already has either team in it.
 */
function seriesFrom(games: PlayoffGame[]): Series[] {
  const all: Series[] = [];
  for (const game of [...games].sort((a, b) => a.date.localeCompare(b.date))) {
    const known = game.sides.flatMap((s) => (s.teamId ? [s.teamId] : []));
    if (known.length === 0) continue;
    let series = all.find(
      (s) =>
        s.round === game.round &&
        s.conference === game.conference &&
        known.some((id) => s.teamIds.includes(id))
    );
    if (!series) {
      series = { round: game.round, conference: game.conference, teamIds: [], seeds: new Map(), games: [] };
      all.push(series);
    }
    series.games.push(game);
    for (const side of game.sides) {
      if (!side.teamId) continue;
      if (!series.teamIds.includes(side.teamId)) series.teamIds.push(side.teamId);
      if (side.seed !== null) series.seeds.set(side.teamId, side.seed);
    }
  }
  return all;
}

/** ESPN's own count, off the last game played — it already includes that game. */
function recordedWins(game: PlayoffGame | undefined): Map<string, number> | null {
  if (!game) return null;
  const wins = new Map<string, number>();
  for (const side of game.sides) {
    if (!side.teamId || side.seriesWins === null) return null;
    wins.set(side.teamId, side.seriesWins);
  }
  return wins;
}

function countedWins(teamIds: string[], played: PlayoffGame[]): Map<string, number> {
  const wins = new Map(teamIds.map((id) => [id, 0]));
  for (const game of played) {
    const winner = game.sides.find((s) => s.won)?.teamId;
    if (winner) wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }
  return wins;
}

/** "nba-round-of-16-east-0" … "nba-final": a slot keeps its id while its tie fills in. */
function tieId(round: number, k: number): string {
  const { id, size } = PLAYOFF_ROUNDS[round];
  if (size === 1) return `nba-${id}`;
  const half = size / 2;
  return `nba-${id}-${k < half ? "east" : "west"}-${k % half}`;
}

/**
 * Where each series of a round sits. The first round goes by its higher seed;
 * every later one by the earlier ties its teams came out of. A series that
 * fits neither way takes the first free slot of its half.
 *
 * Only a first-round series placed by its seed is trusted to carry its winner
 * on: placed blind, it may sit beside the wrong neighbour. Later on that
 * cannot happen — a conference has two semifinals and one final.
 */
function placeSeries(round: number, list: Series[], previous: Tie[]): Slot[] {
  const { size } = PLAYOFF_ROUNDS[round];
  const slots: Slot[] = Array.from({ length: size }, () => ({ trusted: round > 0 }));
  const half = (conference: NbaConference | null): number[] => {
    if (size === 1) return [0];
    const start = conference === "west" ? size / 2 : 0;
    return Array.from({ length: size / 2 }, (_, i) => start + i);
  };
  const preferred = (series: Series): number | undefined => {
    const own = half(series.conference);
    if (round === 0) {
      const seed = Math.min(...series.teamIds.map((id) => series.seeds.get(id) ?? Infinity));
      const k = FIRST_ROUND_SLOT[seed];
      return k === undefined ? undefined : own[k];
    }
    return own.find((k) =>
      [previous[2 * k], previous[2 * k + 1]].some((feeder) =>
        feeder?.teamIds.some((id) => series.teamIds.includes(id))
      )
    );
  };

  const loose: Series[] = [];
  for (const series of list) {
    const k = preferred(series);
    if (k !== undefined && !slots[k].series) slots[k] = { series, trusted: true };
    else loose.push(series);
  }
  for (const series of loose) {
    const k = half(series.conference).find((i) => !slots[i].series);
    if (k !== undefined) slots[k] = { series, trusted: round > 0 };
  }
  return slots;
}

/**
 * One series as a tie, its score in wins.
 *
 * The team that came out of the upper feeder is "home", so the tree keeps
 * its shape — East above West, 1v8 above 4v5 — and a tie ESPN has not drawn
 * yet already names the winners it is waiting for. In the first round, with
 * no feeders, that is the higher seed.
 */
function tieFrom(id: string, slot: Slot, upper: Tie | undefined, lower: Tie | undefined): Tie {
  const { series } = slot;
  const teamIds = [...(series?.teamIds ?? [])].sort(
    (a, b) => (series?.seeds.get(a) ?? Infinity) - (series?.seeds.get(b) ?? Infinity)
  );
  const carried = (feeder: Tie | undefined): string | null =>
    feeder?.trusted ? (feeder.match.winnerTeamId ?? null) : null;
  const fromUpper = teamIds.find((t) => upper?.teamIds.includes(t));
  const fromLower = teamIds.find((t) => lower?.teamIds.includes(t));
  const rest = teamIds.filter((t) => t !== fromUpper && t !== fromLower);
  const home = fromUpper ?? rest.shift() ?? carried(upper);
  const away = fromLower ?? rest.shift() ?? carried(lower);

  const games = series?.games ?? [];
  const played = games.filter((g) => g.played && !g.canceled);
  const last = played[played.length - 1];
  const wins = recordedWins(last) ?? countedWins(teamIds, played);
  const winner = [...wins].find(([, n]) => n >= WINS_TO_ADVANCE)?.[0] ?? null;
  const next = games.find((g) => !g.played && !g.canceled);
  const date = winner ? last?.date : (next ?? last)?.date;
  const score = (team: string | null): number | null =>
    played.length > 0 && team ? (wins.get(team) ?? 0) : null;

  return {
    match: {
      id,
      homeTeamId: home,
      awayTeamId: away,
      homeScore: score(home),
      awayScore: score(away),
      winnerTeamId: winner,
      ...(date ? { date } : {}),
      bestOf: 7,
      games: games
        .filter((g) => !g.canceled)
        .map((g) => {
          const points = (team: string | null): number | null =>
            g.played ? (g.sides.find((s) => s.teamId === team)?.points ?? null) : null;
          return { date: g.date, homeScore: points(home), awayScore: points(away) };
        }),
    },
    teamIds: teamIds.length > 0 ? teamIds : [home, away].filter((t): t is string => t !== null),
    trusted: slot.trusted,
  };
}

/**
 * The postseason as a bracket of best-of-seven series, plus every team in it.
 *
 * Each round is ordered the way `KnockoutBracket` pairs them: the East half
 * then the West, the two ties feeding a later one side by side. Once the
 * first round is known so is the rest of the tree, so the later rounds are
 * there from the start, TBD until their teams are. No postseason game, no
 * rounds. The play-in is a season type of its own and never part of it.
 */
export function playoffsFrom(events: EspnHeaderEvent[]): NbaPlayoffs {
  const games: PlayoffGame[] = [];
  const teams = new Map<string, Team>();
  for (const event of events) {
    if (String(event.seasonType) !== POSTSEASON || !event.date) continue;
    const stage = stageOf(event.note);
    if (!stage) continue;
    const home = event.competitors?.find((c) => c.homeAway === "home");
    const away = event.competitors?.find((c) => c.homeAway === "away");
    for (const c of [home, away]) {
      const code = playoffTeamId(c);
      if (code && !teams.has(code)) teams.set(code, headerTeam(c, code));
    }
    const status = event.fullStatus?.type;
    games.push({
      ...stage,
      date: event.date,
      played: status?.state === "post",
      canceled: status?.name === "STATUS_CANCELED",
      sides: [sideFrom(home), sideFrom(away)],
    });
  }

  const series = seriesFrom(games);
  if (series.length === 0) return { rounds: [], teams: [] };

  const first = Math.min(...series.map((s) => s.round));
  const rounds: BracketRound[] = [];
  let previous: Tie[] = [];
  PLAYOFF_ROUNDS.forEach((round, r) => {
    if (r < first) return;
    const ties = placeSeries(r, series.filter((s) => s.round === r), previous).map((slot, k) =>
      tieFrom(tieId(r, k), slot, previous[2 * k], previous[2 * k + 1])
    );
    rounds.push({ id: round.id, label: round.label, matches: ties.map((t) => t.match) });
    previous = ties;
  });
  return { rounds, teams: [...teams.values()] };
}
