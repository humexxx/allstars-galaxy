import { describe, expect, it } from "vitest";

import type { BracketMatch, BracketRound } from "@/types/sports";

import postseason2026 from "./__fixtures__/espn-nba-postseason-2026.json";
import { playoffsFrom } from "./nba-playoffs";

const logo = (slug: string) =>
  `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/${slug}.png&w=96&h=96&scale=crop`;

type HeaderEvent = Parameters<typeof playoffsFrom>[0][number];

/** A scores-bar answer's events, as `fetchHeader` hands them over. */
const eventsOf = (json: unknown): HeaderEvent[] =>
  (json as { sports?: Array<{ leagues?: Array<{ events?: HeaderEvent[] }> }> }).sports?.[0]?.leagues?.[0]
    ?.events ?? [];

// ESPN's 2025–26 postseason as the scoreboard header sent it, trimmed to what
// the mapper reads, with the play-in and the regular season's last night.
const fixtureEvents = eventsOf(postseason2026);
type HeaderCompetitor = NonNullable<HeaderEvent["competitors"]>[number];

const withCompetitors = (
  event: HeaderEvent,
  change: (c: HeaderCompetitor) => HeaderCompetitor
): HeaderEvent => ({ ...event, competitors: (event.competitors ?? []).map(change) });

/** A game as ESPN lists it before tip-off: nobody has won it, no series record. */
const unplayed = (event: HeaderEvent): HeaderEvent => ({
  ...withCompetitors(event, (c) => ({ ...c, winner: false, seriesRecord: undefined })),
  fullStatus: { type: { name: "STATUS_SCHEDULED", state: "pre" } },
});

/** The first round as it stood at `cutoff`; the later rounds were not drawn yet. */
const firstRoundAt = (cutoff: string): HeaderEvent[] =>
  fixtureEvents
    .filter((e) => e.note?.includes("1st Round"))
    .map((e) => ((e.date ?? "") < cutoff ? e : unplayed(e)));

const line = (m: BracketMatch): string => {
  const [home, away] = [m.homeTeamId ?? "TBD", m.awayTeamId ?? "TBD"];
  return typeof m.homeScore === "number" && typeof m.awayScore === "number"
    ? `${home} ${m.homeScore}–${m.awayScore} ${away}`
    : `${home} v ${away}`;
};
const lines = (round: BracketRound): string[] => round.matches.map(line);

describe("playoffsFrom", () => {
  const { rounds, teams } = playoffsFrom(fixtureEvents);

  it("draws the 2025–26 postseason as four rounds of series", () => {
    expect(rounds.map((r) => [r.id, r.label, r.matches.length])).toEqual([
      ["round-of-16", "First Round", 8],
      ["quarter-final", "Conference Semifinals", 4],
      ["semi-final", "Conference Finals", 2],
      ["final", "NBA Finals", 1],
    ]);
  });

  it("scores each series in wins and names its winner", () => {
    // East then West; in each half 1v8, 4v5, 3v6, 2v7 with the higher seed
    // first. The ids are balldontlie's: ESPN's NY and SA are NYK and SAS.
    expect(rounds.map(lines)).toEqual([
      ["DET 4–3 ORL", "CLE 4–3 TOR", "NYK 4–2 ATL", "BOS 3–4 PHI", "OKC 4–0 PHX", "LAL 4–2 HOU", "DEN 2–4 MIN", "SAS 4–1 POR"],
      ["DET 3–4 CLE", "NYK 4–0 PHI", "OKC 4–0 LAL", "MIN 2–4 SAS"],
      ["CLE 0–4 NYK", "OKC 3–4 SAS"],
      ["NYK 4–1 SAS"],
    ]);
    expect(rounds.map((r) => r.matches.map((m) => m.winnerTeamId))).toEqual([
      ["DET", "CLE", "NYK", "PHI", "OKC", "LAL", "MIN", "SAS"],
      ["CLE", "NYK", "OKC", "SAS"],
      ["NYK", "SAS"],
      ["NYK"],
    ]);
  });

  it("puts the two series that feed a later one side by side, its home team's on top", () => {
    // KnockoutBracket's treeOrder pairs ties by team: the later tie's home
    // side's feeder above, its away side's below. Home being the upper
    // feeder's team, the order survives it — East over West, 1v8 over 4v5.
    for (let r = 1; r < rounds.length; r++) {
      rounds[r].matches.forEach((m, k) => {
        const upper = rounds[r - 1].matches[2 * k];
        const lower = rounds[r - 1].matches[2 * k + 1];
        expect([upper.homeTeamId, upper.awayTeamId]).toContain(m.homeTeamId);
        expect([lower.homeTeamId, lower.awayTeamId]).toContain(m.awayTeamId);
      });
    }
  });

  it("dates a finished series by its deciding game, and every series is a best of seven", () => {
    expect(rounds[0].matches[0].date).toBe("2026-05-03T19:30:00Z"); // DET–ORL, game 7
    expect(rounds[3].matches[0].date).toBe("2026-06-14T00:30:00Z"); // the finals, game 5
    expect(rounds.flatMap((r) => r.matches).every((m) => m.bestOf === 7)).toBe(true);
  });

  it("gives every slot an id of its own", () => {
    const ids = rounds.flatMap((r) => r.matches.map((m) => m.id));
    expect(new Set(ids).size).toBe(15);
    expect(ids[0]).toBe("nba-round-of-16-east-0");
    expect(ids[4]).toBe("nba-round-of-16-west-0");
    expect(ids[14]).toBe("nba-final");
  });

  it("leaves the play-in out and brings the sixteen teams with their logos", () => {
    // Miami and Charlotte only played the play-in; Orlando and Phoenix came
    // through it into the bracket.
    const ids = teams.map((t) => t.id);
    expect(ids).toHaveLength(16);
    expect(ids).not.toContain("MIA");
    expect(ids).not.toContain("CHA");
    expect(teams.find((t) => t.id === "NYK")).toMatchObject({
      name: "New York Knicks",
      shortName: "Knicks",
      code: "NYK",
      logoUrl: logo("ny"),
      primaryColor: "#006BB6",
    });
  });

  it("counts the wins itself when ESPN leaves the series record out", () => {
    const bare = fixtureEvents.map((e) => withCompetitors(e, (c) => ({ ...c, seriesRecord: undefined })));
    expect(playoffsFrom(bare).rounds.map(lines)).toEqual(rounds.map(lines));
  });

  it("dates a series still going by its next game, and draws the rest of the tree TBD", () => {
    const { rounds: early } = playoffsFrom(firstRoundAt("2026-04-28T00:00:00Z"));
    expect(lines(early[0])).toEqual([
      "DET 1–2 ORL", "CLE 2–2 TOR", "NYK 2–2 ATL", "BOS 3–1 PHI", "OKC 3–0 PHX", "LAL 3–1 HOU", "DEN 1–3 MIN", "SAS 3–1 POR",
    ]);
    expect(early[0].matches.map((m) => m.date)).toEqual([
      "2026-04-28T00:00:00Z", "2026-04-29T23:30:00Z", "2026-04-29T00:00:00Z", "2026-04-28T23:00:00Z",
      "2026-04-28T01:30:00Z", "2026-04-30T02:00:00Z", "2026-04-28T02:30:00Z", "2026-04-29T01:30:00Z",
    ]);
    expect(early[0].matches.every((m) => m.winnerTeamId === null)).toBe(true);
    expect(early.slice(1).map(lines)).toEqual([
      ["TBD v TBD", "TBD v TBD", "TBD v TBD", "TBD v TBD"],
      ["TBD v TBD", "TBD v TBD"],
      ["TBD v TBD"],
    ]);
  });

  it("writes a first-round winner into the next round before ESPN draws it", () => {
    // Oklahoma City swept Phoenix and San Antonio beat Portland in five while
    // the other six were still going.
    const { rounds: later } = playoffsFrom(firstRoundAt("2026-04-29T12:00:00Z"));
    expect(later[0].matches[4]).toMatchObject({
      winnerTeamId: "OKC",
      homeScore: 4,
      awayScore: 0,
      date: "2026-04-28T01:30:00Z",
    });
    expect(lines(later[1])).toEqual(["TBD v TBD", "TBD v TBD", "OKC v TBD", "TBD v SAS"]);
  });

  it("carries no winner on from a first round it could not seed", () => {
    // Without seeds the order inside a half is a guess, and a guess must not
    // pair two winners who were never going to meet.
    const unseeded = firstRoundAt("2026-04-29T12:00:00Z").map((e) =>
      withCompetitors(e, (c) => ({ ...c, recordStats: undefined }))
    );
    const { rounds: guessed } = playoffsFrom(unseeded);
    expect(guessed[0].matches.map((m) => m.winnerTeamId).filter(Boolean)).toEqual(["OKC", "SAS"]);
    expect(lines(guessed[1])).toEqual(["TBD v TBD", "TBD v TBD", "TBD v TBD", "TBD v TBD"]);
  });

  it("draws a first round still waiting on the play-in", () => {
    // Until the play-in settles the eighth seeds, their series are against a
    // "TBD" team.
    const waiting = firstRoundAt("2026-04-01T00:00:00Z").map((e) =>
      withCompetitors(e, (c) =>
        c.abbreviation === "ORL" || c.abbreviation === "PHX"
          ? { ...c, abbreviation: "TBD", displayName: "TBD", name: "TBD" }
          : c
      )
    );
    const { rounds: drawn, teams: known } = playoffsFrom(waiting);
    expect(lines(drawn[0])).toEqual([
      "DET v TBD", "CLE v TOR", "NYK v ATL", "BOS v PHI", "OKC v TBD", "LAL v HOU", "DEN v MIN", "SAS v POR",
    ]);
    expect(drawn[0].matches[0].date).toBe("2026-04-19T22:30:00Z"); // Detroit's game 1
    expect(known.map((t) => t.id)).not.toContain("TBD");
  });

  it("has no rounds before the postseason, the play-in included", () => {
    expect(playoffsFrom(fixtureEvents.filter((e) => e.seasonType !== "3"))).toEqual({
      rounds: [],
      teams: [],
    });
    expect(playoffsFrom([])).toEqual({ rounds: [], teams: [] });
  });
});
