import { describe, expect, it } from "vitest";

import { buildLolBracket, buildStageBracket, findChampion, flowBracket, isBracketStage } from "./lol-bracket";

const team = (code: string, gameWins?: number) => ({
  name: code,
  code,
  result: gameWins === undefined ? null : { gameWins },
});

const tie = (id: string, home: string, away: string, score?: [number, number]) => ({
  id,
  teams: [team(home, score?.[0]), team(away, score?.[1])],
});

describe("buildLolBracket", () => {
  // Worlds 2026's knockouts as the API sends them: ONE section, seven
  // matches, nobody drawn yet. The schedule names each match's block.
  const knockouts = {
    name: "Knockouts",
    matches: ["q1", "q2", "q3", "q4", "s1", "s2", "f"].map((id) => tie(id, "TBD", "TBD")),
  };
  const blocks = new Map([
    ["q1", "Quarterfinals"],
    ["q2", "Quarterfinals"],
    ["q3", "Quarterfinals"],
    ["q4", "Quarterfinals"],
    ["s1", "Semifinals"],
    ["s2", "Semifinals"],
    ["f", "Finals"],
  ]);

  it("splits a one-section playoff into the schedule's rounds", () => {
    const rounds = buildLolBracket([knockouts], blocks);
    expect(rounds.map((r) => [r.id, r.label, r.matches.length])).toEqual([
      ["quarter-final", "Quarterfinals", 4],
      ["semi-final", "Semifinals", 2],
      ["final", "Finals", 1],
    ]);
  });

  it("gives a regional playoff its final as its own round", () => {
    // LEC Split 3 2026: eight matches in one "Playoffs" section, the last
    // one scheduled as "Finals". It used to render as one column of eight.
    const section = {
      name: "Playoffs",
      matches: [
        tie("1", "KC", "GX", [3, 1]),
        tie("2", "G2", "VIT", [3, 0]),
        tie("8", "G2", "MKOI", [3, 0]),
      ],
    };
    const rounds = buildLolBracket(
      [section],
      new Map([
        ["1", "Playoffs"],
        ["2", "Playoffs"],
        ["8", "Finals"],
      ])
    );
    expect(rounds.map((r) => r.label)).toEqual(["Playoffs", "Finals"]);
    expect(rounds[1].matches[0]).toMatchObject({ winnerTeamId: "g2", homeScore: 3, awayScore: 0 });
  });

  it("keeps the section whole when the schedule says nothing about it", () => {
    expect(buildLolBracket([knockouts]).map((r) => r.label)).toEqual(["Knockouts"]);
  });

  it("keeps the section whole when its blocks interleave", () => {
    const rounds = buildLolBracket(
      [knockouts],
      new Map([
        ["q1", "Upper"],
        ["q2", "Lower"],
        ["q3", "Upper"],
      ])
    );
    expect(rounds.map((r) => r.label)).toEqual(["Knockouts"]);
  });
});

describe("flowBracket", () => {
  // Worlds 2026's play-ins, a double elimination of four, as Lolesports sends
  // them: one section, one schedule block, nothing linking a match to the
  // ones before it.
  const playIns = [
    tie("m1", "KC", "C9", [3, 2]),
    tie("m2", "MVK", "FUR", [3, 0]),
    tie("m3", "KC", "MVK", [3, 0]),
    tie("m6", "MVK", "FUR", [3, 1]),
    tie("m4", "FUR", "C9", [3, 1]),
    tie("m5", "KC", "MVK", [3, 0]),
  ];
  const schedule = new Map(
    [
      ["m1", "2026-10-15T18:00:00Z"],
      ["m2", "2026-10-15T23:00:00Z"],
      ["m3", "2026-10-16T18:00:00Z"],
      ["m4", "2026-10-16T23:00:00Z"],
      ["m6", "2026-10-17T18:00:00Z"],
      ["m5", "2026-10-18T18:00:00Z"],
    ].map(([id, date]) => [id, { date, bestOf: 5 as const }])
  );

  it("lays a double elimination out by where its teams went, in the order played", () => {
    const { rounds } = flowBracket(playIns, schedule);
    expect(rounds.map((r) => [r.label, r.matches.map((m) => m.id)])).toEqual([
      ["Round 1", ["m1", "m2"]],
      ["Round 2", ["m3", "m4"]],
      ["Round 3", ["m6"]],
      ["Final", ["m5"]],
    ]);
  });

  it("puts a match between two teams that have lost in the lower bracket", () => {
    const sides = Object.fromEntries(
      flowBracket(playIns, schedule).rounds.flatMap((r) => r.matches.map((m) => [m.id, m.side]))
    );
    expect(sides).toEqual({ m1: "upper", m2: "upper", m3: "upper", m4: "lower", m6: "lower", m5: "upper" });
  });

  it("links each winner to their next match, and no loser to theirs", () => {
    expect(flowBracket(playIns, schedule).links).toEqual([
      { from: "m1", to: "m3" },
      { from: "m2", to: "m3" },
      { from: "m4", to: "m6" },
      { from: "m3", to: "m5" },
      { from: "m6", to: "m5" },
    ]);
  });

  it("keeps a knockout's schedule blocks, and rebuilds a block that holds several rounds", () => {
    const knockout = buildStageBracket(
      [{ name: "Knockouts", matches: [tie("q1", "T1", "GEN"), tie("q2", "HLE", "KT"), tie("f", "TBD", "TBD")] }],
      new Map([["q1", "Semifinals"], ["q2", "Semifinals"], ["f", "Finals"]]),
      new Map()
    );
    expect(knockout.rounds.map((r) => r.label)).toEqual(["Semifinals", "Finals"]);
    expect(knockout.links).toBeUndefined();

    const rebuilt = buildStageBracket(
      [{ name: "Play-Ins", matches: playIns }],
      new Map(playIns.map((m) => [m.id, "Play-Ins"])),
      schedule
    );
    expect(rebuilt.rounds).toHaveLength(4);
    expect(rebuilt.links).toHaveLength(5);
  });
});

describe("isBracketStage", () => {
  it("draws the playoff stages, whatever the league calls them", () => {
    expect(isBracketStage("playoffs")).toBe(true);
    expect(isBracketStage("knockouts")).toBe(true);
    // LCK's playoff for Worlds seeding.
    expect(isBracketStage("regional_championship")).toBe(true);
  });

  it("leaves out the stages that are not a round of the bracket", () => {
    expect(isBracketStage("play_ins")).toBe(false);
    expect(isBracketStage("playoff_play_in_knights_rival")).toBe(false);
    expect(isBracketStage("swiss")).toBe(false);
    expect(isBracketStage("regular_season")).toBe(false);
  });
});

describe("findChampion", () => {
  const round = (label: string, ...matches: ReturnType<typeof tie>[]) => ({ label, matches });
  const rounds = (...list: ReturnType<typeof round>[]) =>
    buildLolBracket(
      list.map((r) => ({ name: r.label, matches: r.matches })),
      new Map(list.flatMap((r) => r.matches.map((m) => [m.id, r.label] as const)))
    );

  it("reads the winner of the round named Finals, not of the last round", () => {
    // LPL Split 3 2026: AL won the final; IG won the Regional Qualifier after it.
    const lpl = rounds(
      round("Playoffs", tie("p", "IG", "AL", [2, 3])),
      round("Finals", tie("f", "AL", "BLG", [3, 1])),
      round("Regional Qualifier", tie("rq", "JDG", "IG", [1, 3]))
    );
    expect(findChampion(lpl)).toMatchObject({
      teamId: "al",
      final: { homeTeamId: "al", awayTeamId: "blg", homeScore: 3, awayScore: 1 },
    });
  });

  it("crowns nobody while the final is still being played", () => {
    const live = (score: [number, number], bestOf?: 1 | 3 | 5) =>
      findChampion(
        buildLolBracket(
          [{ name: "Finals", matches: [tie("f", "T1", "GEN", score)] }],
          new Map(),
          bestOf ? new Map([["f", { date: "2026-11-14T19:00:00Z", bestOf }]]) : new Map()
        )
      );
    // T1 lead the best-of-five 2–1: that is not a title.
    expect(live([2, 1], 5)).toBeNull();
    expect(live([3, 1], 5)?.teamId).toBe("t1");
    // Without the schedule, a final is a best-of-five.
    expect(live([2, 0])).toBeNull();
    expect(live([3, 2])?.teamId).toBe("t1");
    expect(live([2, 0], 3)?.teamId).toBe("t1");
  });

  it("is nobody until the final is decided, or without a round named Finals", () => {
    expect(findChampion(rounds(round("Finals", tie("f", "TBD", "TBD"))))).toBeNull();
    expect(findChampion(rounds(round("Playoffs", tie("p", "GEN", "HLE", [3, 1]))))).toBeNull();
    expect(findChampion(undefined)).toBeNull();
  });
});
