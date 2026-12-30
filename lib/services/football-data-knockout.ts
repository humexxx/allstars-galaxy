import "server-only";

import type { BracketMatch, BracketRound, BracketRoundId, Team } from "@/types/sports";
import { goalsOf, isOver, LEAGUE_STAGES, teamFromFd, type FdMatch, type FdScore } from "./football-data-parse";

type FdScoreWithWinner = FdScore & {
  winner?: "HOME_TEAM" | "AWAY_TEAM" | "DRAW" | null;
};

// Knockout rounds we render, ordered final-ward. PLAYOFFS (UCL's pre-R16
// knockout) is intentionally omitted to keep the bracket to four clean columns.
// LAST_32 and THIRD_PLACE only occur in cup tournaments (World Cup).
const KNOCKOUT_ROUND_ORDER: Array<{
  stage: string;
  id: BracketRoundId;
  label: string;
}> = [
  { stage: "LAST_32", id: "round-of-32", label: "Round of 32" },
  { stage: "ROUND_OF_32", id: "round-of-32", label: "Round of 32" },
  { stage: "LAST_16", id: "round-of-16", label: "Round of 16" },
  { stage: "ROUND_OF_16", id: "round-of-16", label: "Round of 16" },
  { stage: "QUARTER_FINALS", id: "quarter-final", label: "Quarterfinals" },
  { stage: "SEMI_FINALS", id: "semi-final", label: "Semifinals" },
  { stage: "THIRD_PLACE", id: "third-place", label: "Third place" },
  { stage: "FINAL", id: "final", label: "Final" },
];

function tieKey(aId: string, bId: string): string {
  return [aId, bId].sort().join("__");
}

/**
 * Collapse a stage's matches into bracket ties. Two-legged ties (R16→SF) appear
 * as two matches with home/away swapped; we pair them by team set, keep leg 1's
 * orientation, and compute the aggregate + winner. The final is a single match.
 */
function buildRoundFromStage(
  stageMatches: FdMatch[],
  round: { id: BracketRoundId; label: string },
  teamsMap: Map<string, Team>,
): BracketRound | null {
  const sorted = [...stageMatches].sort(
    (a, b) => (a.matchday ?? 0) - (b.matchday ?? 0),
  );
  const ties = new Map<
    string,
    { homeId: string | null; awayId: string | null; legs: FdMatch[] }
  >();

  for (const m of sorted) {
    const home = teamFromFd(m.homeTeam);
    const away = teamFromFd(m.awayTeam);
    if (home && !teamsMap.has(home.id)) teamsMap.set(home.id, home);
    if (away && !teamsMap.has(away.id)) teamsMap.set(away.id, away);
    // Undecided pairings (TBD teams) can't be keyed by team set — keep each
    // fixture as its own single-leg tie so the bracket still shows the slot.
    const key =
      home && away ? tieKey(home.id, away.id) : `fixture-${m.id}`;
    const existing = ties.get(key);
    if (existing) {
      existing.legs.push(m);
    } else {
      ties.set(key, {
        homeId: home?.id ?? null,
        awayId: away?.id ?? null,
        legs: [m],
      });
    }
  }

  const matches: BracketMatch[] = [];
  for (const tie of ties.values()) {
    const [leg1, leg2] = tie.legs;
    const homeId = tie.homeId;
    const awayId = tie.awayId;

    if (tie.legs.length === 1) {
      // Single match (final, or one-legged round).
      const ft = goalsOf(leg1.score);
      // football-data names whoever leads as `winner` while the match is
      // still being played, which would crown a champion mid-final.
      const winner =
        isOver(leg1.status) ? (leg1.score as FdScoreWithWinner).winner : null;
      matches.push({
        id: `m-${leg1.id}`,
        homeTeamId: homeId,
        awayTeamId: awayId,
        homeScore: ft.home,
        awayScore: ft.away,
        ...(ft.penalties ? { penalties: ft.penalties } : {}),
        winnerTeamId:
          winner === "HOME_TEAM" ? homeId : winner === "AWAY_TEAM" ? awayId : null,
        date: leg1.utcDate,
      });
      continue;
    }

    // Two legs. Leg 2 swaps home/away, so re-orient to the tie's home team.
    const l1 = goalsOf(leg1.score);
    const l2 = goalsOf(leg2.score);
    const l2HomeForTie = teamFromFd(leg2.homeTeam)?.id === homeId;
    const leg2HomeGoals = l2HomeForTie ? l2.home : l2.away;
    const leg2AwayGoals = l2HomeForTie ? l2.away : l2.home;
    // Aggregate + winner exist only once BOTH legs are final. Summing with
    // `?? 0` while leg 2 is merely scheduled fabricated an aggregate (null
    // goals counted as 0) and bolded a "winner" mid-tie.
    const bothLegsFinished =
      isOver(leg1.status) && isOver(leg2.status);
    const aggHome = bothLegsFinished
      ? (l1.home ?? 0) + (leg2HomeGoals ?? 0)
      : null;
    const aggAway = bothLegsFinished
      ? (l1.away ?? 0) + (leg2AwayGoals ?? 0)
      : null;
    const decisiveWinner = (leg2.score as FdScoreWithWinner).winner;
    const winnerTeamId =
      aggHome === null || aggAway === null
        ? null
        : aggHome > aggAway
          ? homeId
          : aggAway > aggHome
            ? awayId
            : decisiveWinner === "HOME_TEAM"
              ? (l2HomeForTie ? homeId : awayId)
              : decisiveWinner === "AWAY_TEAM"
                ? (l2HomeForTie ? awayId : homeId)
                : null;

    matches.push({
      id: `m-${leg1.id}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      legs: [
        { homeScore: l1.home, awayScore: l1.away, date: leg1.utcDate },
        { homeScore: leg2HomeGoals, awayScore: leg2AwayGoals, date: leg2.utcDate },
      ],
      aggregateHome: aggHome,
      aggregateAway: aggAway,
      winnerTeamId,
      date: leg2.utcDate,
    });
  }

  if (matches.length === 0) return null;
  return { id: round.id, label: round.label, matches };
}

export function buildKnockoutBracket(
  matches: FdMatch[],
  teamsMap: Map<string, Team>,
): BracketRound[] | undefined {
  const byStage = new Map<string, FdMatch[]>();
  for (const m of matches) {
    const stage = m.stage ?? "";
    if (LEAGUE_STAGES.has(stage)) continue;
    (byStage.get(stage) ?? byStage.set(stage, []).get(stage)!).push(m);
  }

  const rounds: BracketRound[] = [];
  for (const round of KNOCKOUT_ROUND_ORDER) {
    const stageMatches = byStage.get(round.stage);
    if (!stageMatches || stageMatches.length === 0) continue;
    const built = buildRoundFromStage(stageMatches, round, teamsMap);
    if (built) rounds.push(built);
  }

  return rounds.length > 0 ? rounds : undefined;
}
