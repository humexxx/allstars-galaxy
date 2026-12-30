import type { BracketLink, BracketMatch, BracketRound, BracketRoundId, LolChampion } from "@/types/sports";
import { teamIdFromCode, type LolesportsStandingsMatch } from "./lol-parse";

export type PlayoffSection = { name: string | null; matches: LolesportsStandingsMatch[] };

/** What only the schedule knows about a match. */
export type ScheduledMatch = { date: string; bestOf: 1 | 3 | 5 };

export const REGULAR_STAGE_SLUGS = new Set([
  "regular_season",
  "regular-season",
  "groups",
  "group_stage",
  "group-stage",
  "swiss",
]);

/**
 * Play-ins decide who reaches the bracket; they are not a round of it. LCK's
 * three play-in matches sat in front of its Regional Championship as if they
 * were its first round.
 */
export function isBracketStage(slug: string | undefined): boolean {
  if (REGULAR_STAGE_SLUGS.has(slug ?? "")) return false;
  return !isPlayInStage(slug);
}

export function isPlayInStage(slug: string | undefined): boolean {
  return /play[-_]?ins?/.test(slug ?? "");
}

const ROUND_BY_TBD: Record<number, { id: BracketRoundId; label: string }> = {
  0: { id: "quarter-final", label: "Early Rounds" },
  1: { id: "semi-final", label: "Semifinals" },
  2: { id: "final", label: "Final" },
};

/** Positional round ids, assigned from the END of the section list (the API
 *  returns sections in bracket order, final last). Guarantees unique ids. */
const ROUND_IDS_FROM_END: BracketRoundId[] = [
  "final",
  "semi-final",
  "quarter-final",
  "round-of-16",
  "round-of-32",
];

/**
 * One section per block of the schedule.
 *
 * The API now returns a whole playoff as ONE section — LEC's eight matches
 * arrived as a single "Playoffs" column, Worlds' quarters, semis and final as
 * one "Knockouts" list. The schedule still names each match's block
 * ("Quarterfinals", "Finals"), and the section lists its matches in bracket
 * order, so consecutive blocks are the rounds.
 */
function splitSectionsByBlock(
  sections: PlayoffSection[],
  blockByMatchId: Map<string, string>,
): PlayoffSection[] {
  return sections.flatMap((section) => {
    const blocks: PlayoffSection[] = [];
    for (const match of section.matches) {
      const block = (match.id && blockByMatchId.get(match.id)) || section.name;
      const last = blocks[blocks.length - 1];
      if (last && last.name === block) last.matches.push(match);
      else blocks.push({ name: block, matches: [match] });
    }
    const distinct = new Set(blocks.map((b) => b.name)).size;
    return distinct > 1 && distinct === blocks.length ? blocks : [section];
  });
}

/**
 * Build bracket rounds from the playoff sections. Each section — or each
 * schedule block within one (see `splitSectionsByBlock`) — becomes one round,
 * labelled with its own name, so rounds stay stable as ties resolve.
 *
 * Falls back to the TBD-count heuristic only when sections carry no names.
 * (The old TBD-only approach collapsed the bracket as the tournament
 * progressed: once a semifinal's teams were decided it had 0 TBDs and
 * migrated into "Early Rounds", so a finished playoff rendered as one mixed
 * column with the final mislabeled.)
 */
export function buildLolBracket(
  sections: PlayoffSection[],
  blockByMatchId: Map<string, string> = new Map(),
  schedule: Map<string, ScheduledMatch> = new Map(),
): BracketRound[] {
  return withSchedule(buildLolRounds(sections, blockByMatchId), schedule);
}

/** Each tie's day and format, which only the schedule knows. */
function withSchedule(
  rounds: BracketRound[],
  schedule: Map<string, ScheduledMatch>,
): BracketRound[] {
  return rounds.map((round) => ({
    ...round,
    matches: round.matches.map((match) => {
      const scheduled = schedule.get(match.id);
      return scheduled ? { ...match, date: scheduled.date, bestOf: scheduled.bestOf } : match;
    }),
  }));
}

function buildLolRounds(
  sections: PlayoffSection[],
  blockByMatchId: Map<string, string>,
): BracketRound[] {
  const named = splitSectionsByBlock(sections, blockByMatchId).filter(
    (s): s is { name: string; matches: LolesportsStandingsMatch[] } =>
      Boolean(s.name) && s.matches.length > 0,
  );
  if (named.length === 0) {
    return partitionBracketByTbd(sections.flatMap((s) => s.matches));
  }
  // Ids come from the end of a five-step list; past five rounds they would
  // repeat, and a round id is a React key.
  if (named.length > ROUND_IDS_FROM_END.length) {
    return partitionBracketByTbd(sections.flatMap((s) => s.matches));
  }
  return named.map((s, idx) => {
    const fromEnd = named.length - 1 - idx;
    const id =
      ROUND_IDS_FROM_END[Math.min(fromEnd, ROUND_IDS_FROM_END.length - 1)];
    return {
      id,
      label: s.name,
      matches: s.matches.map((m, i) => toBracketMatch(m, `${idx}-${i}`)),
    };
  });
}

/**
 * Last-resort grouping by TBD-placeholder count: matches with both teams known
 * are early-round, one TBD = waiting on one prior winner (semis), two TBDs =
 * grand final. Only used when the standings sections carry no names.
 */
function partitionBracketByTbd(
  matches: LolesportsStandingsMatch[],
): BracketRound[] {
  const buckets: LolesportsStandingsMatch[][] = [[], [], []];
  for (const m of matches) {
    const tbd = Math.min(2, m.teams.filter((t) => t.code === "TBD").length);
    buckets[tbd].push(m);
  }
  const rounds: BracketRound[] = [];
  for (let tbd = 0; tbd < buckets.length; tbd++) {
    if (buckets[tbd].length === 0) continue;
    const { id, label } = ROUND_BY_TBD[tbd];
    rounds.push({
      id,
      label,
      matches: buckets[tbd].map((m, i) => toBracketMatch(m, `${tbd}-${i}`)),
    });
  }
  return rounds;
}

export function toBracketMatch(
  m: LolesportsStandingsMatch,
  fallbackId: string,
): BracketMatch {
  const [home, away] = m.teams;
  const homeReal = home && home.code !== "TBD";
  const awayReal = away && away.code !== "TBD";
  const homeWins = home?.result?.gameWins ?? null;
  const awayWins = away?.result?.gameWins ?? null;
  const scored =
    homeWins !== null && awayWins !== null && (homeWins > 0 || awayWins > 0)
      ? { home: homeWins, away: awayWins }
      : null;
  const hasScore = scored !== null;
  const winnerCode =
    scored && home && away
      ? scored.home > scored.away
        ? home.code
        : scored.away > scored.home
          ? away.code
          : null
      : null;
  return {
    id: m.id ?? fallbackId,
    homeTeamId: homeReal ? teamIdFromCode(home.code) : null,
    awayTeamId: awayReal ? teamIdFromCode(away.code) : null,
    homeScore: hasScore ? homeWins : null,
    awayScore: hasScore ? awayWins : null,
    winnerTeamId: winnerCode ? teamIdFromCode(winnerCode) : null,
  };
}

const FINAL_ROUND = /^(grand )?finals?$/i;

/**
 * Who won the round named "Finals". Not the bracket's last round: LPL plays
 * a "Regional Qualifier" after its final, whose winner (IG) was not the
 * champion (AL).
 *
 * A bracket match names whoever leads as its winner, so a final at 1–0 would
 * crown somebody mid-series: the winner must have taken the majority of its
 * best-of, a best-of-five when the schedule never said.
 */
export function findChampion(playoffs: BracketRound[] | undefined): LolChampion | null {
  const final = playoffs?.find((round) => FINAL_ROUND.test(round.label.trim()))?.matches.at(-1);
  if (!final?.winnerTeamId) return null;
  const wins = final.winnerTeamId === final.homeTeamId ? final.homeScore : final.awayScore;
  if ((wins ?? 0) < Math.ceil((final.bestOf ?? 5) / 2)) return null;
  return { teamId: final.winnerTeamId, final };
}

/** Rounds that are a plain knockout: each halving into the next, down to one final. */
function isKnockoutTree(rounds: BracketRound[]): boolean {
  return (
    rounds.length > 0 &&
    rounds[rounds.length - 1].matches.length === 1 &&
    rounds.every((r, i) => i === rounds.length - 1 || r.matches.length === rounds[i + 1].matches.length * 2)
  );
}

/** A team plays twice in one of them: several rounds the schedule did not tell apart. */
function mixesRounds(rounds: BracketRound[]): boolean {
  return rounds.some((round) => {
    const seen = new Set<string>();
    return round.matches.some((m) =>
      [m.homeTeamId, m.awayTeamId].some((id) => {
        if (!id) return false;
        if (seen.has(id)) return true;
        seen.add(id);
        return false;
      }),
    );
  });
}

/**
 * A stage the schedule does not split into rounds — MSI's double elimination
 * is one "Knockouts" block of thirteen and the final, its play-ins one block
 * of six — laid out by where its teams went, since the API links no match to
 * the ones feeding it. In the order they were played, each match sits one
 * column after the later of its teams' previous matches; one between two
 * teams that have both lost before is the lower bracket's; and each winner's
 * next match is linked to the one it won. A last column of one match is the
 * final.
 */
export function flowBracket(
  matches: LolesportsStandingsMatch[],
  schedule: Map<string, ScheduledMatch>,
): { rounds: BracketRound[]; links: BracketLink[] } {
  const inOrder = matches
    .map((m, index) => {
      const match = toBracketMatch(m, `flow-${index}`);
      return { match, index, at: schedule.get(match.id)?.date ?? "" };
    })
    .sort((a, b) => a.at.localeCompare(b.at) || a.index - b.index);

  const column = new Map<string, number>();
  const previous = new Map<string, { id: string; won: boolean }>();
  const losses = new Map<string, number>();
  const links: BracketLink[] = [];
  const placed: Array<{ match: BracketMatch; column: number }> = [];
  let deepest = 0;
  for (const { match } of inOrder) {
    const teams = [match.homeTeamId, match.awayTeamId].filter((id): id is string => Boolean(id));
    const before = teams.flatMap((t) => {
      const p = previous.get(t);
      return p ? [p] : [];
    });
    const at = teams.length > 0 ? 1 + Math.max(0, ...before.map((p) => column.get(p.id) ?? 0)) : deepest + 1;
    column.set(match.id, at);
    deepest = Math.max(deepest, at);
    for (const p of before) if (p.won) links.push({ from: p.id, to: match.id });
    const lower = teams.length > 0 && teams.every((t) => (losses.get(t) ?? 0) > 0);
    placed.push({ match: { ...match, side: lower ? "lower" : "upper" }, column: at });
    for (const t of teams) {
      const won = match.winnerTeamId === t;
      previous.set(t, { id: match.id, won });
      if (match.winnerTeamId && !won) losses.set(t, (losses.get(t) ?? 0) + 1);
    }
  }

  const columns = Array.from({ length: deepest }, (_, i) =>
    placed
      .filter((p) => p.column === i + 1)
      .map((p) => p.match)
      // The upper bracket above the lower, each in the order played.
      .sort((a, b) => (a.side === b.side ? 0 : a.side === "upper" ? -1 : 1)),
  ).filter((c) => c.length > 0);
  const rounds = columns.map((list, i): BracketRound => ({
    id: `round-${i + 1}`,
    label: i === columns.length - 1 && list.length === 1 ? "Final" : `Round ${i + 1}`,
    matches: list,
  }));
  return { rounds: withSchedule(rounds, schedule), links };
}

/**
 * A stage's bracket: the schedule's blocks as its rounds, or — where a block
 * holds several rounds, as a double elimination's does — the rounds its
 * teams' paths make, with the branches between them.
 */
export function buildStageBracket(
  sections: PlayoffSection[],
  blockByMatchId: Map<string, string>,
  schedule: Map<string, ScheduledMatch>,
): { rounds: BracketRound[]; links?: BracketLink[] } {
  const rounds = buildLolBracket(sections, blockByMatchId, schedule);
  if (isKnockoutTree(rounds) || !mixesRounds(rounds)) return { rounds };
  return flowBracket(sections.flatMap((s) => s.matches), schedule);
}
