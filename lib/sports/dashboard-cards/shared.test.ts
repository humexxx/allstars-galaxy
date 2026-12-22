import { describe, expect, it } from "vitest";

import type { BracketRound, DashboardMatch, DashboardSportCard, Match, Team } from "@/types/sports";

import { leadGames, leadOrChampion } from "./shared";

describe("leadOrChampion", () => {
  const club = (id: string, shortName: string): Team => ({ id, name: shortName, shortName, code: id.toUpperCase() });
  const teams = new Map([club("mil", "Brewers"), club("tb", "Rays")].map((t) => [t.id, t]));
  const series: BracketRound[] = [
    {
      id: "final",
      label: "World Series",
      matches: [
        { id: "ws", homeTeamId: "tb", awayTeamId: "mil", homeScore: 1, awayScore: 4, winnerTeamId: "mil", bestOf: 7, date: "2026-10-28T23:00:00Z" },
      ],
    },
  ];
  const game: Match = {
    id: "g1",
    kickoff: "2026-10-28T23:00:00Z",
    homeTeamId: "tb",
    awayTeamId: "mil",
    homeScore: 1,
    awayScore: 4,
    status: "ft",
  };

  it("leads with the champion once the feed has no games left", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-11-15T12:00:00Z") };
    const lead = leadOrChampion([], series, teams, clock);
    expect(lead.featured).toBeUndefined();
    expect(lead.event).toEqual({
      name: "World Series",
      detail: "Best of 7 · Oct 28, 2026",
      status: "completed",
      label: "Season champions",
      winner: "Brewers",
      winnerFace: expect.objectContaining({ id: "mil" }),
      runnerUp: "TB",
      score: "4–1",
    });
  });

  it("draws the postseason's closing rounds beside the champion", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-11-15T12:00:00Z") };
    const tie = (id: string) => ({ id, homeTeamId: "tb", awayTeamId: "mil", homeScore: 1, awayScore: 3, winnerTeamId: "mil" });
    const postseason: BracketRound[] = [
      // Eight ties: too many for a card.
      { id: "round-of-16", label: "Wild Card", matches: Array.from({ length: 8 }, (_, i) => tie(`wc${i}`)) },
      { id: "quarter-final", label: "Division Series", matches: [tie("d1"), tie("d2"), tie("d3"), tie("d4")] },
      { id: "semi-final", label: "League Championship Series", matches: [tie("l1"), tie("l2")] },
      ...series,
    ];
    const lead = leadOrChampion([], postseason, teams, clock);
    expect(lead.bracket).toMatchObject({ label: "Postseason bracket", short: "Bracket" });
    expect(lead.bracket?.rounds.map((r) => `${r.label} ${r.ties.length}`)).toEqual([
      "Division Series 4",
      "League Championship Series 2",
      "World Series 1",
    ]);
    expect(lead.bracket?.rounds.at(-1)?.ties[0]).toMatchObject({
      home: { code: "TB", score: 1, winner: false },
      away: { code: "MIL", score: 4, winner: true },
      playedAt: "2026-10-28T23:00:00Z",
    });
  });

  it("draws the bracket while the postseason is played, from the round on", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-10-10T12:00:00Z") };
    const drawn = (id: string, winnerTeamId?: string) => ({ id, homeTeamId: "tb", awayTeamId: "mil", winnerTeamId });
    const undrawn = (id: string) => ({ id, homeTeamId: null, awayTeamId: null });
    const eight: BracketRound[] = [
      { id: "round-of-16", label: "First round", matches: Array.from({ length: 8 }, (_, i) => drawn(`r${i}`, "mil")) },
      { id: "quarter-final", label: "Division Series", matches: [drawn("d1", "mil"), drawn("d2"), drawn("d3"), drawn("d4")] },
      { id: "semi-final", label: "League Championship Series", matches: [undrawn("l1"), undrawn("l2")] },
      { id: "final", label: "World Series", matches: [undrawn("ws")] },
    ];
    const lead = leadOrChampion([game], eight, teams, clock);
    // Beside the games still listed; the first round is over, so it starts at the one on.
    expect(lead.featured).toBeDefined();
    expect(lead.event).toBeUndefined();
    expect(lead.bracket?.rounds.map((r) => `${r.label} ${r.ties.length}`)).toEqual([
      "Division Series 4",
      "League Championship Series 2",
      "World Series 1",
    ]);
    expect(lead.bracket?.rounds[2].ties[0]).toMatchObject({ home: { tbd: true }, away: { tbd: true }, decided: false });
  });

  it("draws no bracket while the postseason is in a round bigger than the last eight", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-10-01T12:00:00Z") };
    const first: BracketRound[] = [
      { id: "round-of-16", label: "First round", matches: Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, homeTeamId: "tb", awayTeamId: "mil" })) },
      { id: "quarter-final", label: "Division Series", matches: [{ id: "d1", homeTeamId: null, awayTeamId: null }] },
    ];
    const lead = leadOrChampion([game], first, teams, clock);
    expect(lead.bracket).toBeUndefined();
    expect(lead.featured).toBeDefined();
  });

  it("says Just finished for two weeks after the final", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-11-01T12:00:00Z") };
    expect(leadOrChampion([], series, teams, clock).event?.label).toBeUndefined();
  });

  it("keeps the games while there are any, and names nobody before the final is won", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-10-29T12:00:00Z") };
    const withGames = leadOrChampion([game], series, teams, clock);
    expect(withGames.featured).toBeDefined();
    expect(withGames.event).toBeUndefined();
    const open = [{ ...series[0], matches: [{ ...series[0].matches[0], winnerTeamId: null }] }];
    expect(leadOrChampion([], open, teams, clock).event).toBeUndefined();
    expect(leadOrChampion([], undefined, teams, clock).event).toBeUndefined();
  });
});

describe("leadGames", () => {
  const game = (id: string, status: DashboardMatch["status"], startsAt: string): DashboardMatch => ({
    id,
    status,
    startsAt,
    home: { name: "H", code: "H", score: status === "upcoming" ? null : 1, winner: false },
    away: { name: "A", code: "A", score: status === "upcoming" ? null : 0, winner: false },
  });
  const ids = (lead: Pick<DashboardSportCard, "featured" | "following">): string[] =>
    [lead.featured, ...(lead.following ?? [])].filter((m) => m !== undefined).map((m) => m.id);
  // Sunday Oct 25, 9:30pm in Costa Rica.
  const clock = { timeZone: "America/Costa_Rica", now: Date.parse("2026-10-26T03:30:00Z") };

  it("takes yesterday and today on the reader's calendar, not UTC's", () => {
    const lead = leadGames(
      [
        // Friday evening in Costa Rica, though Saturday in UTC: two days back.
        game("fri", "result", "2026-10-24T02:00:00Z"),
        game("sat", "result", "2026-10-24T20:00:00Z"),
        game("sun", "result", "2026-10-25T20:00:00Z"),
        game("mon", "upcoming", "2026-10-26T20:00:00Z"),
      ],
      clock
    );
    expect(ids(lead)).toEqual(["sat", "sun", "mon"]);
  });

  it("keeps the latest three results and at least two games to come, five in all", () => {
    const results = ["r1", "r2", "r3", "r4"].map((id, i) => game(id, "result", `2026-10-25T1${i}:00:00Z`));
    const ahead = ["u1", "u2", "u3", "u4"].map((id, i) => game(id, "upcoming", `2026-10-27T1${i}:00:00Z`));
    expect(ids(leadGames([...ahead, ...results], clock))).toEqual(["r2", "r3", "r4", "u1", "u2"]);
    // Nothing played lately: the games to come fill the box.
    expect(ids(leadGames(ahead, clock))).toEqual(["u1", "u2", "u3", "u4"]);
  });

  it("puts what is live between the results and the games to come", () => {
    const lead = leadGames(
      [
        game("u1", "upcoming", "2026-10-26T20:00:00Z"),
        game("live", "live", "2026-10-26T02:00:00Z"),
        game("r1", "result", "2026-10-25T18:00:00Z"),
        game("u2", "upcoming", "2026-10-27T20:00:00Z"),
      ],
      clock
    );
    expect(ids(lead)).toEqual(["r1", "live", "u1", "u2"]);
  });

  it("shows the latest results when nothing is recent or ahead, and nothing at all with no games", () => {
    const old = ["a", "b"].map((id, i) => game(id, "result", `2026-09-0${i + 1}T20:00:00Z`));
    expect(ids(leadGames(old, clock))).toEqual(["a", "b"]);
    expect(leadGames([], clock)).toEqual({ following: [] });
  });
});
