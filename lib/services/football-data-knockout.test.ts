import { describe, expect, it } from "vitest";

import { buildKnockoutBracket } from "./football-data-knockout";

const team = (name: string, tla: string) => ({ id: tla.length, name, shortName: name, tla });

type MatchInput = {
  id: number;
  home: string;
  away: string;
  utcDate?: string;
  stage?: string;
  status?: "FINISHED" | "TIMED" | "IN_PLAY";
  score?: Record<string, unknown>;
};

const match = ({
  id,
  home,
  away,
  utcDate = "2026-07-01T19:00:00Z",
  stage = "REGULAR_SEASON",
  status = "FINISHED",
  score = { duration: "REGULAR", fullTime: { home: 1, away: 0 } },
}: MatchInput) => ({
  id,
  utcDate,
  status,
  stage,
  matchday: 1,
  score,
  homeTeam: team(home, home.slice(0, 3).toUpperCase()),
  awayTeam: team(away, away.slice(0, 3).toUpperCase()),
});

// The shape football-data sends for a shoot-out, copied from the 2026 World
// Cup: 1–1 after 120 minutes, 3–4 on penalties, and `fullTime` adding the two.
const SHOOTOUT = {
  winner: "AWAY_TEAM",
  duration: "PENALTY_SHOOTOUT",
  fullTime: { home: 4, away: 5 },
  regularTime: { home: 1, away: 1 },
  extraTime: { home: 0, away: 0 },
  penalties: { home: 3, away: 4 },
};

describe("buildKnockoutBracket", () => {
  it("leaves a leg-two shoot-out out of the aggregate and still names the winner", () => {
    const legs = [
      match({
        id: 1,
        home: "Arsenal",
        away: "Inter",
        stage: "LAST_16",
        utcDate: "2027-03-03T20:00:00Z",
        score: { winner: "DRAW", duration: "REGULAR", fullTime: { home: 1, away: 1 } },
      }),
      match({
        id: 2,
        home: "Inter",
        away: "Arsenal",
        stage: "LAST_16",
        utcDate: "2027-03-11T20:00:00Z",
        score: {
          winner: "HOME_TEAM",
          duration: "PENALTY_SHOOTOUT",
          fullTime: { home: 5, away: 3 },
          regularTime: { home: 0, away: 0 },
          extraTime: { home: 0, away: 0 },
          penalties: { home: 5, away: 3 },
        },
      }),
    ];
    legs[1].matchday = 2;
    const [round] = buildKnockoutBracket(legs as never, new Map())!;
    expect(round.matches[0]).toMatchObject({
      aggregateHome: 1,
      aggregateAway: 1,
      winnerTeamId: "inter",
    });
  });
  it("names no winner of a one-leg final still being played", () => {
    const live = match({
      id: 3,
      home: "Argentina",
      away: "France",
      stage: "FINAL",
      status: "IN_PLAY",
      score: { winner: "HOME_TEAM", duration: "REGULAR", fullTime: { home: 1, away: 0 } },
    });
    const [final] = buildKnockoutBracket([live] as never, new Map())!;
    expect(final.id).toBe("final");
    expect(final.matches[0]).toMatchObject({ homeScore: 1, awayScore: 0, winnerTeamId: null });
  });

  it("carries a final's shoot-out beside the draw it settled", () => {
    const decided = match({ id: 4, home: "Argentina", away: "France", stage: "FINAL", score: SHOOTOUT });
    const [final] = buildKnockoutBracket([decided] as never, new Map())!;
    expect(final.matches[0]).toMatchObject({
      homeScore: 1,
      awayScore: 1,
      penalties: { home: 3, away: 4 },
      winnerTeamId: "france",
    });
  });
});
