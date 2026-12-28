import type { SwissExit, SwissPool, SwissStage } from "@/types/sports";
import { toBracketMatch, type ScheduledMatch } from "./lol-bracket";
import { teamIdFromCode, toMatchStatus, type LolesportsStandingsMatch } from "./lol-parse";

type SwissShape = {
  winsToAdvance: number;
  lossesToExit: number;
  /** Matches per pool, round by round, best record first. */
  rounds: { wins: number; losses: number; matches: number }[][];
  exits: { wins: number; losses: number; slots: number }[];
};

const byRecord = (
  a: { wins: number; losses: number },
  b: { wins: number; losses: number },
): number => b.wins - a.wins || a.losses - b.losses;

/**
 * The pools a Swiss stage plays for this many teams, counts only. Null when a
 * pool would hold an odd number of teams, which no real format has.
 */
function swissShape(teams: number, winsToAdvance: number, lossesToExit: number): SwissShape | null {
  type Pool = { wins: number; losses: number; teams: number };
  let pools: Pool[] = [{ wins: 0, losses: 0, teams }];
  const rounds: SwissShape["rounds"] = [];
  const exits = new Map<string, Pool>();
  while (pools.length > 0) {
    const next = new Map<string, Pool>();
    const round: SwissShape["rounds"][number] = [];
    for (const pool of pools.sort(byRecord)) {
      if (pool.teams % 2 !== 0) return null;
      round.push({ wins: pool.wins, losses: pool.losses, matches: pool.teams / 2 });
      for (const [wins, losses] of [
        [pool.wins + 1, pool.losses],
        [pool.wins, pool.losses + 1],
      ]) {
        const into = wins === winsToAdvance || losses === lossesToExit ? exits : next;
        const key = `${wins}-${losses}`;
        const target = into.get(key) ?? { wins, losses, teams: 0 };
        target.teams += pool.teams / 2;
        into.set(key, target);
      }
    }
    rounds.push(round);
    pools = Array.from(next.values());
  }
  return {
    winsToAdvance,
    lossesToExit,
    rounds,
    exits: Array.from(exits.values())
      .sort(byRecord)
      .map((e) => ({ wins: e.wins, losses: e.losses, slots: e.teams })),
  };
}

/**
 * The Swiss formats that play exactly this many matches, likeliest first.
 * Worlds' is 16 teams, through on three wins and out on three losses: 33.
 */
function swissShapesFor(matchCount: number, knownTeams: number): SwissShape[] {
  const shapes: SwissShape[] = [];
  for (const wins of [3, 2, 4]) {
    for (let teams = Math.max(4, knownTeams + (knownTeams % 2)); teams <= 64; teams += 2) {
      const shape = swissShape(teams, wins, wins);
      const total = shape?.rounds.flat().reduce((sum, p) => sum + p.matches, 0);
      if (shape && total === matchCount) shapes.push(shape);
    }
  }
  return shapes;
}

/** The team that won a finished match, by code. */
function swissWinner(match: LolesportsStandingsMatch): string | null {
  const [home, away] = match.teams;
  if (!home || !away || home.code === "TBD" || away.code === "TBD") return null;
  if (home.result?.outcome === "win") return home.code;
  if (away.result?.outcome === "win") return away.code;
  if (match.state !== "completed") return null;
  const homeWins = home.result?.gameWins ?? 0;
  const awayWins = away.result?.gameWins ?? 0;
  if (homeWins === awayWins) return null;
  return homeWins > awayWins ? home.code : away.code;
}

/**
 * Worlds' Swiss stage as pools and exits, so it can be drawn as the tree it
 * is rather than a list of cards.
 *
 * The API sends the stage as one section of matches, round by round and best
 * record first within a round, and says nothing about which record a match
 * was played on. That order is the only key, so it is checked: every team the
 * results place in a match must be on that match's record, or the stage is not
 * drawn at all rather than drawn wrong.
 */
export function buildSwissStage(
  matches: LolesportsStandingsMatch[],
  schedule: Map<string, ScheduledMatch> = new Map(),
): SwissStage | null {
  if (matches.length === 0) return null;
  const known = new Set(
    matches.flatMap((m) => m.teams.filter((t) => t.code !== "TBD").map((t) => t.code)),
  );
  for (const shape of swissShapesFor(matches.length, known.size)) {
    const stage = fitSwissShape(shape, matches, schedule);
    if (stage) return stage;
  }
  return null;
}

function fitSwissShape(
  shape: SwissShape,
  matches: LolesportsStandingsMatch[],
  schedule: Map<string, ScheduledMatch>,
): SwissStage | null {
  const records = new Map<string, { wins: number; losses: number }>();
  const recordOf = (code: string) => records.get(code) ?? { wins: 0, losses: 0 };
  // Each exit's teams in the order they got there.
  const finished = new Map<string, string[]>();
  let next = 0;
  const rounds: SwissPool[][] = [];
  for (const [r, round] of shape.rounds.entries()) {
    const pools: SwissPool[] = [];
    for (const [p, slot] of round.entries()) {
      const played = matches.slice(next, next + slot.matches);
      next += slot.matches;
      for (const match of played) {
        for (const t of match.teams) {
          if (t.code === "TBD") continue;
          const rec = recordOf(t.code);
          if (rec.wins !== slot.wins || rec.losses !== slot.losses) return null;
        }
      }
      for (const match of played) {
        const winner = swissWinner(match);
        if (!winner) continue;
        for (const t of match.teams) {
          const before = recordOf(t.code);
          const rec =
            t.code === winner
              ? { wins: before.wins + 1, losses: before.losses }
              : { wins: before.wins, losses: before.losses + 1 };
          records.set(t.code, rec);
          if (rec.wins === shape.winsToAdvance || rec.losses === shape.lossesToExit) {
            const key = `${rec.wins}-${rec.losses}`;
            finished.set(key, [...(finished.get(key) ?? []), teamIdFromCode(t.code)]);
          }
        }
      }
      pools.push({
        wins: slot.wins,
        losses: slot.losses,
        matches: played.map((m, i) => {
          const scheduled = m.id ? schedule.get(m.id) : undefined;
          return {
            ...toBracketMatch(m, `swiss-${r}-${p}-${i}`),
            status: toMatchStatus(m.state ?? "unstarted"),
            ...(scheduled ? { date: scheduled.date, bestOf: scheduled.bestOf } : {}),
          };
        }),
      });
    }
    rounds.push(pools);
  }
  const exits: SwissExit[] = shape.exits.map((exit) => ({
    ...exit,
    advanced: exit.wins === shape.winsToAdvance,
    teamIds: finished.get(`${exit.wins}-${exit.losses}`) ?? [],
  }));
  return {
    winsToAdvance: shape.winsToAdvance,
    lossesToExit: shape.lossesToExit,
    rounds,
    exits,
  };
}
