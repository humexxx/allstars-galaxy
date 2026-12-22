import { describe, expect, it } from "vitest";

import { getFootballLeague } from "@/lib/data/sports/football";
import type { BracketRound, Match } from "@/types/sports";

import { footballCard } from "./football";

describe("footballCard", () => {
  const base = { sportId: "football", label: "Football", emoji: "⚽" } as const;
  const league = getFootballLeague("uefa-champions-league");
  const [a, b] = league.teams;
  const drawn = (id: string, winnerTeamId?: string) => ({ id, homeTeamId: a.id, awayTeamId: b.id, winnerTeamId });
  const open = (id: string) => ({ id, homeTeamId: null, awayTeamId: null });

  const sixteenRound = (decided: boolean): BracketRound => ({
    id: "round-of-16",
    label: "Round of 16",
    matches: Array.from({ length: 8 }, (_, i) => drawn(`r${i}`, decided ? a.id : undefined)),
  });

  it("draws no bracket while the knockout is in a round bigger than the last eight", () => {
    const knockout: BracketRound[] = [
      sixteenRound(false),
      { id: "quarter-final", label: "Quarter-finals", matches: [open("q0"), open("q1"), open("q2"), open("q3")] },
    ];
    const card = footballCard(base, { ...league, knockout });
    expect(card.bracket).toBeUndefined();
    // The table stands as it did in the league phase.
    expect(card.tables).toEqual(footballCard(base, { ...league, knockout: [] }).tables);
  });

  it("draws the bracket from the quarter-finals on, slots TBD, a two-legged tie by its aggregate", () => {
    const knockout: BracketRound[] = [
      sixteenRound(true),
      {
        id: "quarter-final",
        label: "Quarter-finals",
        matches: [
          { ...drawn("q0", a.id), homeScore: 1, awayScore: 1, aggregateHome: 3, aggregateAway: 2 },
          drawn("q1"),
          drawn("q2"),
          drawn("q3"),
        ],
      },
      { id: "semi-final", label: "Semi-finals", matches: [{ id: "s0", homeTeamId: a.id, awayTeamId: null }, open("s1")] },
      { id: "final", label: "Final", matches: [open("f")] },
    ];
    const bracket = footballCard(base, { ...league, knockout }).bracket!;
    expect(bracket.label).toBe(`${league.league.name} knockout`);
    expect(bracket.rounds.map((r) => `${r.label} ${r.ties.length}`)).toEqual([
      "Quarter-finals 4",
      "Semi-finals 2",
      "Final 1",
    ]);
    expect(bracket.rounds[0].ties[0]).toMatchObject({ home: { score: 3, winner: true }, away: { score: 2 } });
    // A slot waiting for a winner, beside the side already through.
    expect(bracket.rounds[1].ties[0]).toMatchObject({ home: { code: a.code }, away: { code: "TBD", tbd: true } });
  });

  it("scores a home-and-away final by the legs played while its return leg is still to come", () => {
    const final = (legs: { homeScore: number | null; awayScore: number | null }[]) => ({
      id: "f",
      homeTeamId: a.id,
      awayTeamId: b.id,
      legs,
      aggregateHome: null,
      aggregateAway: null,
      winnerTeamId: null,
    });
    const rounds = (legs: Parameters<typeof final>[0]): BracketRound[] => [
      { id: "semi-final", label: "Semi-finals", matches: [drawn("s0", a.id), drawn("s1", b.id)] },
      { id: "final", label: "Final", matches: [final(legs)] },
    ];
    const tie = (legs: Parameters<typeof final>[0]) =>
      footballCard(base, { ...league, knockout: rounds(legs) }).bracket!.rounds.at(-1)!.ties[0];
    // A goalless first leg is a score, not a tie still to start.
    expect(tie([{ homeScore: 0, awayScore: 0 }, { homeScore: null, awayScore: null }])).toMatchObject({
      home: { score: 0, winner: false },
      away: { score: 0, winner: false },
      decided: false,
      // Each game goes with the tie, so the card can print them beside the aggregate.
      legs: [{ home: 0, away: 0 }, { home: null, away: null }],
    });
    expect(tie([{ homeScore: 2, awayScore: 1 }])).toMatchObject({ home: { score: 2 }, away: { score: 1 } });
    expect(tie([{ homeScore: null, awayScore: null }])).toMatchObject({ home: { score: null }, away: { score: null } });
  });

  it("does not take a preliminary round for the bracket, and treats a feed's stand-in club as nobody", () => {
    // MLS: two wild-card games feed one slot each of an eight-tie Round One.
    const rest: BracketRound[] = [
      { id: "quarter-final", label: "Conference semi-finals", matches: [open("q0"), open("q1"), open("q2"), open("q3")] },
      { id: "semi-final", label: "Conference finals", matches: [open("s0"), open("s1")] },
      { id: "final", label: "MLS Cup", matches: [open("f")] },
    ];
    const wildCard: BracketRound = { id: "round-1", label: "Wild card", matches: [drawn("w0"), drawn("w1")] };
    const roundOne: BracketRound = { id: "round-of-16", label: "Round One", matches: Array.from({ length: 8 }, (_, i) => drawn(`r${i}`)) };
    // The wild card is on: two ties, but not the last eight — no two-tie "bracket".
    expect(footballCard(base, { ...league, knockout: [wildCard, roundOne, ...rest] }).bracket).toBeUndefined();

    // Round One played, the conference semi-finals on, one of them against ESPN's stand-in club.
    const standIn = { ...a, id: "tbd-away", name: "TBD Away", shortName: "TBD Away", code: "TBD" };
    const semis: BracketRound = {
      ...rest[0],
      matches: [{ id: "q0", homeTeamId: a.id, awayTeamId: "tbd-away" }, drawn("q1"), drawn("q2"), drawn("q3")],
    };
    const played = (r: BracketRound): BracketRound => ({ ...r, matches: r.matches.map((m) => ({ ...m, winnerTeamId: a.id })) });
    const late = footballCard(base, {
      ...league,
      teams: [...league.teams, standIn],
      knockout: [played(wildCard), played(roundOne), semis, rest[1], rest[2]],
    }).bracket!;
    expect(late.rounds.map((r) => r.label)).toEqual(["Conference semi-finals", "Conference finals", "MLS Cup"]);
    expect(late.rounds[0].ties[0].away).toMatchObject({ code: "TBD", tbd: true });
    expect(late.rounds[0].ties[0].home.tbd).toBeUndefined();
  });

  it("leads with the round being played, and gives the third-place game no column", () => {
    const worldCup: BracketRound[] = [
      sixteenRound(true),
      { id: "quarter-final", label: "Quarter-finals", matches: [drawn("q0"), drawn("q1"), drawn("q2"), drawn("q3")] },
      { id: "semi-final", label: "Semi-finals", matches: [open("s0"), open("s1")] },
      { id: "third-place", label: "Third place", matches: [open("t")] },
      { id: "final", label: "Final", matches: [open("f")] },
    ];
    const bracket = footballCard(base, { ...league, knockout: worldCup }).bracket!;
    expect(bracket.rounds.map((r) => r.label)).toEqual(["Quarter-finals", "Semi-finals", "Final"]);

    // Four columns that all fit: the one being played is on the card.
    const four: BracketRound[] = [
      { id: "round-1", label: "Wild card", matches: [drawn("w0"), drawn("w1"), drawn("w2"), drawn("w3")] },
      {
        id: "quarter-final",
        label: "Division series",
        matches: ["d0", "d1", "d2", "d3"].map((id, i) => ({ id, homeTeamId: league.teams[i].id, awayTeamId: null })),
      },
      { id: "semi-final", label: "Championship series", matches: [open("s0"), open("s1")] },
      { id: "final", label: "World Series", matches: [open("f")] },
    ];
    const early = footballCard(base, { ...league, knockout: four }).bracket!;
    expect(early.rounds.map((r) => `${r.label} ${r.ties.length}`)).toEqual([
      "Wild card 4",
      "Division series 4",
      "Championship series 2",
    ]);
  });

  it("reads the legs of a tie nobody is drawn into as one slot", () => {
    const knockout: BracketRound[] = [
      sixteenRound(true),
      { id: "quarter-final", label: "Quarter-finals", matches: [drawn("q0", a.id), drawn("q1"), drawn("q2"), drawn("q3")] },
      {
        id: "semi-final",
        label: "Semi-finals",
        matches: [
          { id: "l0", homeTeamId: a.id, awayTeamId: null },
          open("l1"),
          { id: "l2", homeTeamId: null, awayTeamId: a.id },
          open("l3"),
        ],
      },
      { id: "final", label: "Final", matches: [open("f")] },
    ];
    const semis = footballCard(base, { ...league, knockout }).bracket!.rounds[1];
    expect(semis.ties.map((t) => t.id)).toEqual(["l0", "l3"]);
  });

  it("skips a round too big for a card, and draws nothing with nobody drawn", () => {
    const sixteen: BracketRound = { id: "round-of-32", label: "Round of 32", matches: Array.from({ length: 16 }, (_, i) => drawn(`t${i}`)) };
    const later: BracketRound[] = [
      { id: "round-of-16", label: "Round of 16", matches: Array.from({ length: 8 }, (_, i) => open(`r${i}`)) },
      { id: "quarter-final", label: "Quarter-finals", matches: [open("q0"), open("q1"), open("q2"), open("q3")] },
    ];
    // The round of 32 is being played; the columns that fit have nobody in them yet.
    expect(footballCard(base, { ...league, knockout: [sixteen, ...later] }).bracket).toBeUndefined();
    expect(footballCard(base, { ...league, knockout: [] }).bracket).toBeUndefined();
  });
});

describe("footballCard for a cup that is won", () => {
  const base = { sportId: "football", label: "Football", emoji: "⚽" } as const;
  const league = getFootballLeague("uefa-champions-league");
  const [a, b] = league.teams;
  const july = { timeZone: "UTC", now: Date.parse("2026-07-20T12:00:00Z") };
  const played = (id: string, status: Match["status"], kickoff: string): Match => ({
    id,
    kickoff,
    homeTeamId: a.id,
    awayTeamId: b.id,
    homeScore: status === "scheduled" || status === "postponed" ? null : 2,
    awayScore: status === "scheduled" || status === "postponed" ? null : 1,
    status,
  });
  const final = (winnerTeamId?: string): BracketRound[] => [
    {
      id: "final",
      label: "Final",
      matches: [
        { id: "f", homeTeamId: a.id, awayTeamId: b.id, homeScore: 2, awayScore: 1, winnerTeamId, date: "2026-05-30T19:00:00Z" },
      ],
    },
  ];
  const matches = [played("semi", "ft", "2026-05-06T19:00:00Z"), played("f", "aet", "2026-05-30T19:00:00Z")];

  it("leads with the competition and its champion, not with results from months ago", () => {
    const card = footballCard(base, { ...league, matches, knockout: final(a.id) }, july);

    expect(card.featured).toBeUndefined();
    expect(card.following).toBeUndefined();
    expect(card.matches).toEqual([]);
    expect(card.event).toEqual({
      // The competition, where a US league's card names its final series.
      name: league.league.name,
      detail: "Final · May 30, 2026",
      status: "completed",
      label: "Season champions",
      winner: a.shortName,
      winnerFace: expect.objectContaining({ id: a.id }),
      runnerUp: b.code,
      score: "2–1",
    });
    // Its table is still there under the champion.
    expect(card.tables.map((t) => t.id)).toEqual(["table"]);
  });

  it("is won all the same with a game left postponed or cancelled", () => {
    const card = footballCard(
      base,
      {
        ...league,
        matches: [...matches, played("off", "postponed", "2026-04-01T19:00:00Z"), played("gone", "cancelled", "2026-04-02T19:00:00Z")],
        knockout: final(a.id),
      },
      july
    );

    expect(card.event?.winner).toBe(a.shortName);
    expect(card.featured).toBeUndefined();
  });

  it.each(["scheduled", "live"] as const)("keeps its games while one is %s, final won or not", (status) => {
    const card = footballCard(
      base,
      { ...league, matches: [...matches, played("next", status, "2026-07-21T19:00:00Z")], knockout: final(a.id) },
      july
    );

    expect(card.event).toBeUndefined();
    expect(card.featured).toBeDefined();
    expect([card.featured!, ...card.following!].map((m) => m.status)).toContain(status === "live" ? "live" : "upcoming");
  });

  it("keeps its latest results when everything is played and the final names no winner", () => {
    const undecided = footballCard(base, { ...league, matches, knockout: final() }, july);
    expect(undecided.event).toBeUndefined();
    expect(undecided.featured).toMatchObject({ status: "result" });

    // A league, which has no knockout at all.
    const noCup = footballCard(base, { ...league, matches, knockout: [] }, july);
    expect(noCup.event).toBeUndefined();
    expect(noCup.featured).toMatchObject({ status: "result" });
  });
});
