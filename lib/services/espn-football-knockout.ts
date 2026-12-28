import "server-only";

import type { BracketMatch, BracketRound, BracketRoundId, Match, MatchStatus, Team } from "@/types/sports";
import { FINISHED, seriesTie, type HeaderEvent, type Series } from "./espn-scoreboard";

type PlayoffFormat =
  /** One game, a shoot-out if level. */
  | "single"
  /** MLS's Round One: best of three, every game settled on the day. */
  | "series"
  /** Home and away, on aggregate. */
  | "two-legged";

export type KnockoutRound = {
  id: BracketRoundId;
  /** The column's heading: "Round One", "Conference finals". */
  label: string;
  /** A game's stage in the match list: "Conference final". */
  matchLabel: string;
  size: number;
  format: PlayoffFormat;
  /** Drawn only when a game of it is on: Costa Rica's grand final is played only some seasons. */
  optional?: boolean;
};

export type Phase =
  | { kind: "league"; label?: string }
  | { kind: "knockout"; round: number; half: 0 | 1 | null; label: string }
  | { kind: "other"; label?: string };

export type FootballGame = {
  match: Match;
  teams: Team[];
  winnerTeamId: string | null;
  /** The side ESPN says goes through on this game, for a tie's deciding leg. */
  advancingTeamId: string | null;
  phase: Phase;
};

/** What the draw needs of a league. */
type KnockoutLeague = {
  id: string;
  rounds: readonly KnockoutRound[];
  drawn?: boolean;
};

/** A knockout game, oriented as ESPN has it. */
type KnockoutGame = {
  round: number;
  half: 0 | 1 | null;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  penalties?: { home: number; away: number };
  date: string;
  status: MatchStatus;
  winnerTeamId: string | null;
  advancingTeamId: string | null;
};

/** One pairing of a round: a single game, a series, or a tie's two legs. */
type Contest = { round: number; half: 0 | 1 | null; teamIds: [string, string]; games: KnockoutGame[] };

/**
 * Games into pairings: a pair of clubs meets once a round, so the round and
 * the pair are its key. A postponed game comes back as one of its own, and a
 * cancelled one — a Game 3 nobody needed — is not one of them.
 */
function contestsFrom(games: KnockoutGame[]): Contest[] {
  const byKey = new Map<string, Contest>();
  const inPlay = games
    .filter((g) => g.status !== "postponed" && g.status !== "cancelled")
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  for (const game of inPlay) {
    const key = `${game.round}|${[game.homeTeamId, game.awayTeamId].sort().join("|")}`;
    let contest = byKey.get(key);
    if (!contest) {
      contest = { round: game.round, half: game.half, teamIds: [game.homeTeamId, game.awayTeamId], games: [] };
      byKey.set(key, contest);
    }
    contest.games.push(game);
  }
  return [...byKey.values()];
}

/** `game` from `home`'s side: the bracket draws a tie's upper feeder first. */
function oriented(game: KnockoutGame, home: string): KnockoutGame {
  if (game.homeTeamId === home) return game;
  return {
    ...game,
    homeTeamId: game.awayTeamId,
    awayTeamId: game.homeTeamId,
    homeScore: game.awayScore,
    awayScore: game.homeScore,
    ...(game.penalties ? { penalties: { home: game.penalties.away, away: game.penalties.home } } : {}),
  };
}

/** The last game of a one-game pairing (a replay replaces the one before). */
function singleTie(id: string, contest: Contest, home: string): BracketMatch {
  const game = oriented(contest.games[contest.games.length - 1], home);
  return {
    id,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    ...(game.penalties ? { penalties: game.penalties } : {}),
    winnerTeamId: FINISHED.has(game.status) ? game.winnerTeamId : null,
    date: game.date,
  };
}

/**
 * A home-and-away tie: each leg from the tie's first side, the aggregate once
 * both are over, and who goes through — ESPN's word on the second leg first
 * (its notes say "Alajuelense advance 4-1 on aggregate"), else the aggregate,
 * else the second leg's shoot-out. One leg alone is the first, whatever its
 * score: the return leg is still to come.
 */
function twoLeggedTie(id: string, contest: Contest, home: string): BracketMatch {
  const games = contest.games.slice(-2).map((g) => oriented(g, home));
  const [first, second] = games;
  const away = contest.teamIds.find((t) => t !== home) ?? first.awayTeamId;
  const legs = games.map((g) => ({ homeScore: g.homeScore, awayScore: g.awayScore, date: g.date }));
  if (!second) {
    return { id, homeTeamId: home, awayTeamId: away, legs, aggregateHome: null, aggregateAway: null, winnerTeamId: null, date: first.date };
  }
  const over = games.every((g) => FINISHED.has(g.status));
  const aggregateHome = over ? (first.homeScore ?? 0) + (second.homeScore ?? 0) : null;
  const aggregateAway = over ? (first.awayScore ?? 0) + (second.awayScore ?? 0) : null;
  let winnerTeamId: string | null = null;
  if (over && aggregateHome !== null && aggregateAway !== null) {
    winnerTeamId =
      second.advancingTeamId ??
      (aggregateHome > aggregateAway ? home : aggregateAway > aggregateHome ? away : second.winnerTeamId);
  }
  return {
    id,
    homeTeamId: home,
    awayTeamId: away,
    legs,
    aggregateHome,
    aggregateAway,
    ...(second.penalties ? { penalties: second.penalties } : {}),
    winnerTeamId,
    date: second.date,
  };
}

/** Round One, best of three: wins, not goals. Game one's home side, the higher seed, first. */
function seriesTieOf(id: string, contest: Contest): BracketMatch {
  const series: Series = { round: contest.round, half: contest.half, teamIds: contest.teamIds, games: contest.games };
  return seriesTie(series, id, 3);
}

type Tie = { match: BracketMatch; teamIds: string[] };

function tieOf(id: string, contest: Contest, format: PlayoffFormat, home: string): BracketMatch {
  switch (format) {
    case "series":
      return seriesTieOf(id, contest);
    case "two-legged":
      return twoLeggedTie(id, contest, home);
    case "single":
      return singleTie(id, contest, home);
  }
}

/**
 * A first round's pairings in the order their winners meet, by the better
 * seed of each: MLS's Round One, in each conference, 1 v 8 above 4 v 5, then
 * 2 v 7 above 3 v 6; Costa Rica's semi-finals, 1 v 4 above 2 v 3.
 */
const SEED_ORDER: Record<number, readonly number[]> = { 1: [1], 2: [1, 2], 4: [1, 4, 2, 3] };

/**
 * Where each pairing of a round sits. The first round goes by seed, each
 * conference in its own half; every later one by the ties its clubs came out
 * of, slot k being fed by the last round's 2k and 2k + 1. A pairing that fits
 * neither takes the first free slot of its half.
 */
function placeRound(
  list: Contest[],
  size: number,
  previous: Tie[],
  seedOf: (teamId: string) => number | undefined
): Array<Contest | undefined> {
  const slots: Array<Contest | undefined> = Array.from({ length: size }, () => undefined);
  const halving = previous.length === size * 2;
  const perHalf = size > 1 ? size / 2 : size;
  const ownSlots = ({ half }: Contest): number[] => {
    if (half === null || size === 1) return Array.from({ length: size }, (_, i) => i);
    return Array.from({ length: perHalf }, (_, i) => half * perHalf + i);
  };
  const loose: Contest[] = [];
  for (const contest of list) {
    let k: number | undefined;
    if (halving) {
      k = ownSlots(contest).find(
        (i) =>
          !slots[i] &&
          [previous[2 * i], previous[2 * i + 1]].some((f) => f?.teamIds.some((t) => contest.teamIds.includes(t)))
      );
    } else if (previous.length === 0) {
      const seeds = contest.teamIds.map(seedOf).filter((s): s is number => s !== undefined);
      const { half } = contest;
      const whole = half === null || size === 1;
      const slot = seeds.length > 0 ? (SEED_ORDER[whole ? size : perHalf] ?? []).indexOf(Math.min(...seeds)) : -1;
      const start = whole ? 0 : half * perHalf;
      if (slot !== -1 && !slots[start + slot]) k = start + slot;
    }
    if (k === undefined) loose.push(contest);
    else slots[k] = contest;
  }
  for (const contest of loose) {
    const k = ownSlots(contest).find((i) => !slots[i]) ?? slots.findIndex((s) => !s);
    if (k !== undefined && k !== -1) slots[k] = contest;
  }
  return slots;
}

/**
 * The knockout as a bracket, built from its games: ESPN has no bracket that
 * names clubs. From the first round with a game on, every round is there, a
 * slot TBD until its clubs are known — or naming the winners it waits for.
 * The East's half above the West's.
 */
export function knockoutFrom(
  games: KnockoutGame[],
  league: KnockoutLeague,
  seedOf: (teamId: string) => number | undefined
): BracketRound[] {
  const contests = league.drawn ? inDrawOrder(contestsFrom(games), league.rounds.length) : contestsFrom(games);
  const first = league.rounds.findIndex((_, r) => contests.some((c) => c.round === r));
  if (first === -1) return [];
  const rounds: BracketRound[] = [];
  let previous: Tie[] = [];
  league.rounds.forEach((round, r) => {
    if (r < first) return;
    const list = contests.filter((c) => c.round === r);
    if (round.optional && list.length === 0) return;
    // MLS's wild card feeds one slot of Round One, not a pair of them.
    const feeders = previous.length === round.size * 2 ? previous : [];
    const slots = placeRound(list, round.size, feeders, seedOf);
    const ties = slots.map((contest, k): Tie => {
      const id = round.size === 1 ? `${league.id}-${round.id}` : `${league.id}-${round.id}-${k}`;
      const upper = feeders[2 * k];
      const lower = feeders[2 * k + 1];
      if (!contest) {
        const home = upper?.match.winnerTeamId ?? null;
        const away = lower?.match.winnerTeamId ?? null;
        return {
          match: {
            id,
            homeTeamId: home,
            awayTeamId: away,
            homeScore: null,
            awayScore: null,
            winnerTeamId: null,
            ...(round.format === "series" ? { bestOf: 3 as const } : {}),
          },
          teamIds: [home, away].filter((t): t is string => t !== null),
        };
      }
      const home = upper?.teamIds.find((t) => contest.teamIds.includes(t)) ?? contest.teamIds[0];
      return { match: tieOf(id, contest, round.format, home), teamIds: [...contest.teamIds] };
    });
    rounds.push({ id: round.id, label: round.label, matches: ties.map((t) => t.match) });
    previous = ties;
  });
  return rounds;
}

/**
 * A drawn cup's pairings, each round in the order its winners meet: the
 * final's two sides, then the ties they came out of, and so on down, so the
 * bracket's lines join a tie to the one it fed. A round nobody has come out
 * of yet keeps the order its games were played in.
 */
function inDrawOrder(contests: Contest[], roundCount: number): Contest[] {
  const byRound = Array.from({ length: roundCount }, (_, r) => contests.filter((c) => c.round === r));
  let order: string[] = [];
  for (let r = roundCount - 1; r >= 0; r--) {
    const list = byRound[r];
    if (list.length === 0) continue;
    const placed: Contest[] = [];
    for (const teamId of order) {
      const fed = list.find((c) => !placed.includes(c) && c.teamIds.includes(teamId));
      if (fed) placed.push(fed);
    }
    const ordered = [...placed, ...list.filter((c) => !placed.includes(c))];
    byRound[r] = ordered;
    // The next round down is ordered by these ties' sides, the first side first.
    order = ordered.flatMap((c) => c.teamIds);
  }
  return byRound.flat();
}

/** The knockout's games of `events` played within `span`, each once. */
export function knockoutGamesFrom<E extends Pick<HeaderEvent, "id" | "date">>(
  events: E[],
  span: { from: string; to: string },
  gameOf: (event: E) => FootballGame | null
): { games: KnockoutGame[]; teams: Team[] } {
  const seen = new Set<string>();
  const games: KnockoutGame[] = [];
  const teams: Team[] = [];
  for (const event of events) {
    const date = event.date?.slice(0, 10) ?? "";
    if (!event.id || seen.has(event.id) || date < span.from || date > span.to) continue;
    seen.add(event.id);
    const game = gameOf(event);
    if (!game || game.phase.kind !== "knockout") continue;
    teams.push(...game.teams);
    const { match } = game;
    games.push({
      round: game.phase.round,
      half: game.phase.half,
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      homeScore: match.homeScore,
      awayScore: match.awayScore,
      ...(match.penalties ? { penalties: match.penalties } : {}),
      date: match.kickoff,
      status: match.status,
      winnerTeamId: game.winnerTeamId,
      advancingTeamId: game.advancingTeamId,
    });
  }
  return { games, teams };
}
