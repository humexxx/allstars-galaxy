import { describe, expect, it } from "vitest";

import type { BracketRound, RacquetData, RacquetTournament, Team } from "@/types/sports";

import { racquetCard } from "./racquet";

describe("racquetCard", () => {
  const tournament = (id: string, status: RacquetTournament["status"]): RacquetTournament => ({
    id,
    name: id,
    location: "Somewhere",
    startDate: "2026-10-19",
    endDate: "2026-10-25",
    status,
  });
  const tour = (tournaments: RacquetTournament[]): RacquetData => ({
    tour: "atp",
    season: 2026,
    rankings: [],
    tournaments,
  });
  const base = { sportId: "tennis", label: "Tennis", emoji: "🎾" } as const;

  it("leads with the tournament on, else the next to start", () => {
    const week = tour([tournament("Paris Masters", "upcoming"), tournament("Vienna", "live")]);
    expect(racquetCard(base, week, "ATP").event).toMatchObject({ name: "Vienna", status: "live" });
    const off = tour([tournament("Paris Masters", "upcoming")]);
    expect(racquetCard(base, off, "ATP").event).toMatchObject({ name: "Paris Masters", status: "upcoming" });
  });

  it("leads with the calendar's next event in a gap the feed has nothing for, else the last one played", () => {
    // After the tour finals: the feed's only event is long won, the next has no draw yet.
    const finals: RacquetTournament = { ...tournament("finals", "completed"), endDate: "2026-11-22", champion: "J. Sinner" };
    const gap: RacquetData = {
      ...tour([finals]),
      calendar: [
        { id: "finals", name: "ATP Finals", startDate: "2026-11-15", endDate: "2026-11-22", status: "completed" },
        { id: "next-gen", name: "Next Gen Finals", startDate: "2026-12-08", endDate: "2026-12-13", status: "upcoming" },
      ],
    };
    const december = { timeZone: "UTC", now: Date.parse("2026-12-02T12:00:00Z") };
    expect(racquetCard(base, gap, "ATP", december).event).toMatchObject({
      name: "Next Gen Finals",
      status: "upcoming",
      href: "/portal/entertainment/sports/tennis/next-gen",
    });
    // Nothing left on the calendar: the last event, as the feed scored it.
    const over = { ...gap, calendar: gap.calendar!.slice(0, 1) };
    expect(racquetCard(base, over, "ATP", december).event).toMatchObject({
      name: "finals",
      label: "Latest event",
      winner: "J. Sinner",
    });
  });

  it("keeps the tournament won yesterday on the reader's calendar, with its champion, over the next one", () => {
    const paris: RacquetTournament = {
      ...tournament("Paris Masters", "completed"),
      startDate: "2026-11-02",
      endDate: "2026-11-08",
      champion: "C. Alcaraz",
      runnerUp: "J. Sinner",
    };
    const stockholm = { ...tournament("Stockholm", "live"), startDate: "2026-11-09", endDate: "2026-11-15" };
    const week = tour([paris, stockholm]);
    // Monday 11pm in Costa Rica, already Tuesday in UTC.
    const monday = { timeZone: "America/Costa_Rica", now: Date.parse("2026-11-10T05:00:00Z") };
    expect(racquetCard(base, week, "ATP", monday).event).toMatchObject({
      name: "Paris Masters",
      status: "completed",
      winner: "C. Alcaraz",
      runnerUp: "J. Sinner",
    });

    const tuesday = { timeZone: "America/Costa_Rica", now: Date.parse("2026-11-10T15:00:00Z") };
    const next = racquetCard(base, week, "ATP", tuesday).event;
    expect(next).toMatchObject({ name: "Stockholm", status: "live" });
    expect(next?.winner).toBeUndefined();
  });

  it("does not lead with a finished tournament nobody is named the champion of", () => {
    const paris = { ...tournament("Paris Masters", "completed"), endDate: "2026-11-08" };
    const week = tour([paris, tournament("Stockholm", "upcoming")]);
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    expect(racquetCard(base, week, "ATP", monday).event).toMatchObject({ name: "Stockholm" });
  });

  describe("the faces on the lead event", () => {
    const player = (id: string, seed: string): Team => ({ id, name: "🇺🇸", shortName: id, code: seed, logoUrl: `${id}.png` });
    const players = [player("fritz", "1"), player("tirante", ""), player("rune", "3"), player("ruud", "2"), player("paul", "4")];
    const rounds = (winnerTeamId?: string): BracketRound[] => [
      {
        id: "semi-final",
        label: "Semi-finals",
        matches: [
          { id: "s1", homeTeamId: "fritz", awayTeamId: "paul", winnerTeamId: "fritz" },
          { id: "s2", homeTeamId: "ruud", awayTeamId: "tirante", winnerTeamId: "tirante" },
          { id: "q1", homeTeamId: "rune", awayTeamId: "tirante", winnerTeamId: "tirante" },
        ],
      },
      { id: "final", label: "Final", matches: [{ id: "f", homeTeamId: "fritz", awayTeamId: "tirante", winnerTeamId }] },
    ];
    const won: RacquetTournament = { ...tournament("Stockholm", "completed"), champion: "fritz", runnerUp: "tirante" };
    const sunday = { timeZone: "UTC", now: Date.parse("2026-10-25T20:00:00Z") };

    it("carries the draw's three best seeds and the winner of its final", () => {
      const week = { ...tour([{ ...won, bracket: rounds("fritz") }]), drawPlayers: players };
      const event = racquetCard(base, week, "ATP", sunday).event!;
      expect(event.seeds?.map((p) => p.id)).toEqual(["fritz", "ruud", "rune"]);
      expect(event.winnerFace?.id).toBe("fritz");
      // How far each got, for its tooltip; no ranking, as this tour's list is empty.
      expect(event.profiles).toEqual({
        fritz: { ranking: undefined, result: "Champion" },
        ruud: { ranking: undefined, result: "Lost in the Semi-finals" },
        rune: { ranking: undefined, result: "Lost in the Semi-finals" },
      });
    });

    it("finds a player's ranking by the name both lists print, and a pair's by each surname", () => {
      const ranked = (position: number, shortName: string) =>
        ({ position, name: shortName, shortName, countryCode: "US", flagEmoji: "🇺🇸", points: 4635, movement: 0 });
      const week = {
        ...tour([{ ...won, bracket: rounds("fritz") }]),
        drawPlayers: players,
        rankings: [ranked(4, "fritz"), ranked(9, "ruud")],
      };
      const profiles = racquetCard(base, week, "ATP", sunday).event!.profiles!;
      expect(profiles.fritz.ranking).toBe("#4 · 4,635 pts");
      expect(profiles.rune.ranking).toBeUndefined();

      const pair = { id: "fritz", name: "T. Fritz / C. Ruud", shortName: "Fritz / Ruud", code: "1" };
      const padel = { ...base, sportId: "padel", label: "Padel" } as const;
      const pairs = {
        ...tour([{ ...won, bracket: rounds("fritz") }]),
        drawPlayers: [pair, ...players.slice(1)],
        rankings: [ranked(1, "T. Fritz"), ranked(2, "C. Ruud")],
      };
      expect(racquetCard(padel, pairs, "Premier Padel", sunday).event!.profiles!.fritz.ranking).toBe("#1 / #2");
    });

    it("names no winner while the final is unplayed", () => {
      const week = { ...tour([{ ...tournament("Stockholm", "live"), bracket: rounds() }]), drawPlayers: players };
      const event = racquetCard(base, week, "ATP", sunday).event!;
      expect(event.seeds).toHaveLength(3);
      expect(event.winnerFace).toBeUndefined();
    });

    it("draws the event's last rounds by surname, with the sets each side won", () => {
      const final = rounds("fritz");
      final[1].matches[0] = {
        ...final[1].matches[0],
        date: "2026-10-25",
        legs: [
          { homeScore: 6, awayScore: 4 },
          { homeScore: 7, awayScore: 6 },
        ],
      };
      const named = players.map((p) => (p.id === "fritz" ? { ...p, shortName: "T. Fritz" } : p));
      const week = { ...tour([{ ...won, bracket: final }]), drawPlayers: named };
      const bracket = racquetCard(base, week, "ATP", sunday).bracket!;
      expect(bracket).toMatchObject({ label: "Stockholm draw", short: "Draw" });
      expect(bracket.rounds.map((r) => r.label)).toEqual(["Semi-finals", "Final"]);
      expect(bracket.rounds[1].ties[0]).toMatchObject({
        // The seed and the face, not the flag; an unseeded player has no seed.
        home: { code: "Fritz", score: 2, winner: true, seed: "1", photos: ["fritz.png"] },
        away: { code: "tirante", score: 0, winner: false, seed: undefined, photos: ["tirante.png"] },
        decided: true,
        playedAt: "2026-10-25",
      });
    });

    it("counts a set only once it is won, not the one in play", () => {
      const live = rounds();
      live[1].matches[0] = {
        ...live[1].matches[0],
        legs: [
          { homeScore: 6, awayScore: 4 },
          { homeScore: 2, awayScore: 3 },
        ],
      };
      const week = { ...tour([{ ...tournament("Stockholm", "live"), bracket: live }]), drawPlayers: players };
      const tie = racquetCard(base, week, "ATP", sunday).bracket!.rounds.at(-1)!.ties[0];
      expect([tie.home.score, tie.away.score]).toEqual([1, 0]);
    });

    it("draws no bracket while the event is before its last eight, even with a quarter-final drawn", () => {
      const sixteen = Array.from({ length: 16 }, (_, i) => ({ id: `r${i}`, homeTeamId: "fritz", awayTeamId: "paul" }));
      const early: BracketRound[] = [
        { id: "round-of-32", label: "Round of 32", matches: sixteen },
        { id: "quarter-final", label: "Quarter-finals", matches: [{ id: "q0", homeTeamId: "fritz", awayTeamId: "ruud" }] },
      ];
      const week = { ...tour([{ ...tournament("Stockholm", "live"), bracket: early }]), drawPlayers: players };
      expect(racquetCard(base, week, "ATP", sunday).bracket).toBeUndefined();
    });

    it("draws no bracket for an event still to start", () => {
      const next = { ...tournament("Stockholm", "upcoming"), bracket: rounds() };
      const week = { ...tour([next]), drawPlayers: players };
      expect(racquetCard(base, week, "ATP", sunday).bracket).toBeUndefined();
    });

    it("reads a draw the feed did not ship, and goes without when there is none", () => {
      const week = tour([won]);
      expect(racquetCard(base, week, "ATP", sunday).event?.seeds).toBeUndefined();
      const draw = { tournamentId: "Stockholm", rounds: rounds("fritz"), players };
      const event = racquetCard(base, week, "ATP", sunday, draw).event!;
      expect(event.seeds?.map((p) => p.id)).toEqual(["fritz", "ruud", "rune"]);
      expect(event.winnerFace?.id).toBe("fritz");
    });
  });

  it("links the tournament to its own page, not the sport's", () => {
    const week = tour([tournament("vienna-2026", "live")]);
    expect(racquetCard(base, week, "ATP").event?.href).toBe("/portal/entertainment/sports/tennis/vienna-2026");
    const padel = { ...base, sportId: "padel", label: "Padel" } as const;
    expect(racquetCard(padel, week, "Premier Padel").event?.href).toBe(
      "/portal/entertainment/sports/padel/vienna-2026"
    );
  });
});
