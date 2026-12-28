import { describe, expect, it } from "vitest";

import { currentSeason, logoFor } from "./nba-teams";

const logo = (slug: string) =>
  `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/${slug}.png&w=96&h=96&scale=crop`;

describe("currentSeason", () => {
  it("names a season by the year it starts in", () => {
    // The NBA labels 2026–27 as "2026", and before October the season that
    // matters is still the previous one.
    expect(currentSeason(new Date("2026-08-24"))).toBe(2025);
    expect(currentSeason(new Date("2026-10-20"))).toBe(2026);
  });

  it("flips on October 1, the day ESPN's season starts", () => {
    expect(currentSeason(new Date(2026, 8, 30, 12))).toBe(2025);
    expect(currentSeason(new Date(2026, 9, 1, 12))).toBe(2026);
  });
});

describe("logoFor", () => {
  it("names the file the way ESPN names the team", () => {
    // The six balldontlie spells differently; ESPN's files go by ESPN's
    // abbreviation, and the naive "nop" / "uta" are 404s.
    expect(logoFor("GSW")).toBe(logo("gs"));
    expect(logoFor("NOP")).toBe(logo("no"));
    expect(logoFor("NYK")).toBe(logo("ny"));
    expect(logoFor("SAS")).toBe(logo("sa"));
    expect(logoFor("UTA")).toBe(logo("utah"));
    expect(logoFor("WAS")).toBe(logo("wsh"));
  });

  it("lower-cases everybody else's own abbreviation", () => {
    expect(logoFor("LAL")).toBe(logo("lal"));
    expect(logoFor("BKN")).toBe(logo("bkn"));
  });

  it("guesses nothing for a team it does not know", () => {
    expect(logoFor("EST")).toBeUndefined();
  });
});
