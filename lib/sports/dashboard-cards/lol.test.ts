import { describe, expect, it } from "vitest";

import type { BracketMatch, DashboardSportCard, LolData, LolMatch, LolRegion, LolSplit, Team } from "@/types/sports";

import { lolCard, swissRecords } from "./lol";

describe("the LoL card after MSI or First Stand", () => {
  const base = { sportId: "lol", label: "League of Legends", emoji: "🎮" } as const;
  const team = (code: string): Team => ({ id: code.toLowerCase(), name: code, shortName: code, code });
  function finished(
    region: LolRegion,
    name: string,
    [winner, loser]: [string, string],
    date: string
  ): LolSplit {
    const final: BracketMatch = {
      id: `${region}-final`,
      homeTeamId: winner.toLowerCase(),
      awayTeamId: loser.toLowerCase(),
      homeScore: 3,
      awayScore: 1,
      winnerTeamId: winner.toLowerCase(),
      date,
      bestOf: 5,
    };
    return {
      region,
      name,
      season: "2027",
      ...(region === "msi" || region === "first-stand" ? { international: true } : {}),
      teams: [team(winner), team(loser)],
      standings: [],
      matches: [],
      playoffs: [{ id: "final", label: "Finals", matches: [final] }],
      champion: { teamId: final.winnerTeamId!, final },
    };
  }

  it("lists each league's next tournament under the bracket once the feed has them", () => {
    const card = lolCard(base, {
      splits: [finished("msi", "MSI 2027", ["T1", "GEN"], "2027-07-12T19:00:00Z")],
      upcoming: [
        { region: "lck", name: "LCK Cup", startDate: "2027-01-14" },
        { region: "first-stand", name: "First Stand 2027", startDate: "2027-03-10" },
      ],
    });

    expect(card.tables.map((t) => t.label)).toEqual(["Coming up"]);
    expect(card.bracket?.rounds.map((r) => r.label)).toEqual(["Finals"]);
    expect(card.tables[0].rows.map((r) => `${r.name} ${r.value}`)).toEqual([
      "LCK Cup Jan 14, 2027",
      "First Stand 2027 Mar 10, 2027",
    ]);
  });

  it.each([
    ["first-stand", "First Stand 2027"],
    ["msi", "MSI 2027"],
  ] as const)("with no bracket to draw after %s, the split winners are the latest champions, not the season's", (region, name) => {
    const card = lolCard(base, {
      splits: [
        { ...finished(region, name, ["GEN", "BLG"], "2027-03-22T12:00:00Z"), playoffs: undefined },
        finished("lck", "LCK Split 1", ["HLE", "T1"], "2027-03-01T08:00:00Z"),
        finished("lec", "LEC Split 1", ["G2", "FNC"], "2027-03-08T16:00:00Z"),
      ],
    });

    expect(card.context).toBe(name);
    expect(card.bracket).toBeUndefined();
    expect(card.tables.map((t) => ({ label: t.label, rows: t.rows.map((r) => `${r.code} ${r.value}`) }))).toEqual([
      { label: "Latest champions", rows: [`GEN ${region === "msi" ? "MSI" : "First Stand"}`, "HLE LCK", "G2 LEC"] },
    ]);
  });
});

describe("the LoL card for a league whose split is over", () => {
  const base = { sportId: "lol", label: "League of Legends", emoji: "🎮" } as const;
  const december = { timeZone: "UTC", now: Date.parse("2026-12-18T12:00:00Z") };
  const team = (code: string): Team => ({ id: code.toLowerCase(), name: code, shortName: code, code });
  const game = (id: string, home: string, away: string, status: LolMatch["status"], date: string): LolMatch => ({
    id,
    homeTeamId: home.toLowerCase(),
    awayTeamId: away.toLowerCase(),
    homeScore: status === "ft" ? 3 : null,
    awayScore: status === "ft" ? 1 : null,
    bestOf: 5,
    date,
    status,
    stageLabel: "Finals",
  });
  /** A league's split with its final played on `date` and `winner` its champion. */
  function won(region: LolRegion, name: string, [winner, loser]: [string, string], date: string): LolSplit {
    const final: BracketMatch = {
      id: `${region}-final`,
      homeTeamId: winner.toLowerCase(),
      awayTeamId: loser.toLowerCase(),
      homeScore: 3,
      awayScore: 1,
      winnerTeamId: winner.toLowerCase(),
      date,
      bestOf: 5,
    };
    return {
      region,
      name,
      season: "2026",
      teams: [team(winner), team(loser)],
      standings: [
        { position: 1, teamId: winner.toLowerCase(), wins: 14, losses: 4 },
        { position: 2, teamId: loser.toLowerCase(), wins: 12, losses: 6 },
      ],
      matches: [game(`${region}-final`, winner, loser, "ft", date)],
      playoffs: [{ id: "final", label: "Finals", matches: [final] }],
      champion: { teamId: winner.toLowerCase(), final },
    };
  }
  const lck = won("lck", "LCK Split 3", ["GEN", "HLE"], "2026-09-28T08:00:00Z");
  const lec = won("lec", "LEC Split 3", ["G2", "FNC"], "2026-09-27T15:00:00Z");
  const upcoming: LolData["upcoming"] = [
    { region: "lec", name: "LEC Versus", startDate: "2027-01-10" },
    { region: "lck", name: "LCK Cup", startDate: "2027-01-14" },
    { region: "first-stand", name: "First Stand 2027", startDate: "2027-03-10" },
  ];
  const rows = (card: DashboardSportCard, id: string): string[] | undefined =>
    card.tables.find((t) => t.id === id)?.rows.map((r) => `${r.name} ${r.value}`);

  it("leads with the split and its champion, not with September's results", () => {
    const card = lolCard(base, { splits: [lck, lec], upcoming }, "lck", december);

    expect(card.competitions?.value).toBe("lck");
    expect(card.featured).toBeUndefined();
    expect(card.following).toBeUndefined();
    expect(card.matches).toEqual([]);
    expect(card.event).toEqual({
      name: "LCK Split 3",
      detail: "Finals · BO5 · Sep 28, 2026",
      status: "completed",
      label: "Latest event",
      winner: "GEN",
      winnerFace: expect.objectContaining({ code: "GEN" }),
      runnerUp: "HLE",
      score: "3–1",
    });
  });

  it("keeps the league's final table under what comes next, its own tournament first", () => {
    const card = lolCard(base, { splits: [lck, lec], upcoming }, "lck", december);

    expect(card.tables.map((t) => t.label)).toEqual(["Coming up", "Standings"]);
    // LEC's starts sooner, but this is LCK's card.
    expect(rows(card, "coming-up")).toEqual([
      "LCK Cup Jan 14, 2027",
      "LEC Versus Jan 10, 2027",
      "First Stand 2027 Mar 10, 2027",
    ]);
    expect(rows(card, "standings")).toEqual(["GEN 14–4", "HLE 12–6"]);
    // No list of the season's champions in the table's place.
    expect(card.tables.map((t) => t.id)).not.toContain("champions");
  });

  it("keeps the table alone while Lolesports lists nothing to come", () => {
    const card = lolCard(base, { splits: [lck] }, "lck", december);

    expect(card.event?.winner).toBe("GEN");
    expect(card.tables.map((t) => t.label)).toEqual(["Standings"]);
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Split 3" }]);
  });

  it("offers a finished league by the tournament to wait for and the day it starts", () => {
    const stillOn: LolSplit = {
      ...lec,
      champion: undefined,
      matches: [...lec.matches, game("lec-next", "G2", "FNC", "scheduled", "2026-12-19T17:00:00Z")],
    };
    const card = lolCard(base, { splits: [lck, stillOn], upcoming }, null, december);

    expect(card.competitions?.options).toEqual([
      { id: "lck", label: "LCK Cup · from Jan 14" },
      // Still being played: its own name, whatever is announced after it.
      { id: "lec", label: "LEC Split 3" },
    ]);
  });

  it("keeps an international event's own name in the picker, champion and all", () => {
    const worlds: LolSplit = { ...won("worlds", "Worlds 2026", ["T1", "GEN"], "2026-11-14T08:00:00Z"), international: true };
    const card = lolCard(
      base,
      { splits: [worlds, lck], upcoming: [...upcoming, { region: "worlds", name: "Worlds 2027", startDate: "2027-10-20" }] },
      null,
      december
    );

    expect(card.event?.name).toBe("Worlds 2026");
    expect(card.competitions?.options.map((o) => o.label)).toEqual(["Worlds 2026", "LCK Cup · from Jan 14"]);
    // And its "Coming up" stays by date: next year's Worlds is not moved to the top.
    expect(rows(card, "coming-up")).toEqual([
      "LEC Versus Jan 10, 2027",
      "LCK Cup Jan 14, 2027",
      "First Stand 2027 Mar 10, 2027",
      "Worlds 2027 Oct 20, 2027",
    ]);
  });

  it("leaves a split with games still to play as it was: its games, its table, its name", () => {
    const playing: LolSplit = {
      ...lck,
      champion: undefined,
      matches: [
        game("semi", "GEN", "HLE", "ft", "2026-12-17T08:00:00Z"),
        game("final", "GEN", "HLE", "scheduled", "2026-12-19T08:00:00Z"),
      ],
    };
    const card = lolCard(base, { splits: [playing], upcoming }, "lck", december);

    expect(card.event).toBeUndefined();
    expect(card.featured).toMatchObject({ status: "result" });
    expect(card.following?.map((m) => m.status)).toEqual(["upcoming"]);
    expect(card.context).toBe("LCK Split 3 · Finals");
    expect(card.tables.map((t) => t.label)).toEqual(["Standings"]);
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Split 3" }]);
  });

  it("does not call a split over on its champion alone while a game is unplayed or live", () => {
    for (const status of ["scheduled", "live"] as const) {
      const split: LolSplit = {
        ...lck,
        matches: [...lck.matches, game("extra", "GEN", "HLE", status, "2026-12-18T12:30:00Z")],
      };
      const card = lolCard(base, { splits: [split], upcoming }, "lck", december);

      expect(card.event, status).toBeUndefined();
      expect(card.featured, status).toBeDefined();
      expect(card.competitions?.options, status).toEqual([{ id: "lck", label: "LCK Split 3" }]);
    }
  });

  it("is over all the same with a game that was postponed or cancelled and never played", () => {
    const split: LolSplit = {
      ...lck,
      matches: [
        ...lck.matches,
        game("off", "GEN", "HLE", "postponed", "2026-09-20T08:00:00Z"),
        game("gone", "GEN", "HLE", "cancelled", "2026-09-21T08:00:00Z"),
      ],
    };
    const card = lolCard(base, { splits: [split], upcoming }, "lck", december);

    expect(card.event?.winner).toBe("GEN");
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Cup · from Jan 14" }]);
  });
});

describe("swissRecords", () => {
  const tie = (id: string, home: string | null, away: string | null, winner: string | null = null) => ({
    id,
    homeTeamId: home,
    awayTeamId: away,
    winnerTeamId: winner,
    status: winner ? ("ft" as const) : ("scheduled" as const),
  });

  it("is empty until a match has been decided", () => {
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [[{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig"), tie("2", "t1", "los")] }]],
      exits: [],
    };
    expect(swissRecords(stage)).toEqual([]);
  });

  it("ranks every team by its record so far, best first", () => {
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [
        [{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig", "gen"), tie("2", "t1", "los", "t1")] }],
        [
          { wins: 1, losses: 0, matches: [tie("3", "gen", "t1", "t1")] },
          { wins: 0, losses: 1, matches: [tie("4", "ig", "los")] },
        ],
      ],
      exits: [],
    };
    expect(swissRecords(stage).map((r) => [r.teamId, `${r.wins}-${r.losses}`])).toEqual([
      ["t1", "2-0"],
      ["gen", "1-1"],
      ["ig", "0-1"],
      ["los", "0-1"],
    ]);
  });

  it("does not count a series still being played, even with a leader", () => {
    const live = { ...tie("3", "gen", "t1", "t1"), status: "live" as const };
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [
        [{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig", "gen"), tie("2", "t1", "los", "t1")] }],
        [{ wins: 1, losses: 0, matches: [live] }],
      ],
      exits: [],
    };
    expect(swissRecords(stage).map((r) => [r.teamId, `${r.wins}-${r.losses}`])).toEqual([
      ["gen", "1-0"],
      ["t1", "1-0"],
      ["ig", "0-1"],
      ["los", "0-1"],
    ]);
  });
});
