import { describe, expect, it } from "vitest";

import { goalsOf } from "./football-data-parse";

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

describe("goalsOf", () => {
  it("takes the shoot-out back out of the score", () => {
    expect(goalsOf(SHOOTOUT as never)).toEqual({
      home: 1,
      away: 1,
      penalties: { home: 3, away: 4 },
    });
  });

  it("subtracts the penalties when the provider sends no regular time", () => {
    const bare = { ...SHOOTOUT, regularTime: undefined, extraTime: undefined };
    expect(goalsOf(bare as never)).toMatchObject({ home: 1, away: 1 });
  });

  it("keeps extra-time goals, which are part of the result", () => {
    expect(
      goalsOf({
        duration: "EXTRA_TIME",
        fullTime: { home: 3, away: 2 },
        regularTime: { home: 2, away: 2 },
        extraTime: { home: 1, away: 0 },
        penalties: null,
      } as never)
    ).toEqual({ home: 3, away: 2 });
  });
});
