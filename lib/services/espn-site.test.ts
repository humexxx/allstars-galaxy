import { describe, expect, it } from "vitest";

import { espnTeamFrom, standingStat, standingStatOrType, type EspnStandingEntry, type EspnTeam } from "./espn-site";

const yankees: EspnTeam = {
  abbreviation: "NYY",
  displayName: "New York Yankees",
  shortDisplayName: "Yankees",
  color: "132448",
  logo: "https://a.espncdn.com/i/teamlogos/mlb/500/scoreboard/nyy.png",
  logos: [
    { href: "https://a.espncdn.com/i/teamlogos/mlb/500/nyy.png", rel: ["full", "default"] },
    { href: "https://a.espncdn.com/i/teamlogos/mlb/500-dark/nyy.png", rel: ["full", "dark"] },
  ],
};

describe("espnTeamFrom", () => {
  it("keys a club by its abbreviation in lower case, with its default logo and colour", () => {
    const team = espnTeamFrom(yankees);
    expect(team).toMatchObject({
      id: "nyy",
      name: "New York Yankees",
      shortName: "Yankees",
      code: "NYY",
      primaryColor: "#132448",
    });
    expect(team?.logoUrl).toContain("nyy.png");
    expect(team?.logoUrl).not.toContain("dark");
  });

  it("leaves out an undecided playoff slot", () => {
    expect(espnTeamFrom({ abbreviation: "TBD" })).toBeNull();
    expect(espnTeamFrom({})).toBeNull();
    expect(espnTeamFrom(undefined)).toBeNull();
  });

  it("falls back to the code for a name ESPN leaves out", () => {
    expect(espnTeamFrom({ abbreviation: "NYY" })).toMatchObject({ name: "NYY", shortName: "NYY" });
  });

  it("takes the league's own logo, colour and aliases", () => {
    const team = espnTeamFrom(yankees, {
      logo: (t) => t.logo,
      colour: (code) => (code === "NY" ? "#FFFFFF" : undefined),
      alias: { NYY: "NY" },
    });
    expect(team).toMatchObject({ id: "ny", code: "NY", primaryColor: "#FFFFFF" });
    expect(team?.logoUrl).toContain("scoreboard");
  });
});

describe("standingStat", () => {
  const entry: EspnStandingEntry = {
    stats: [
      { name: "wins", type: "wins", displayValue: "50", value: 50 },
      { name: "gamesBehind", displayValue: "-", value: 0 },
      { name: "Last Ten Games", type: "lasttengames", displayValue: "7-3" },
    ],
  };

  it("reads a stat by name", () => {
    expect(standingStat(entry, "wins")).toEqual({ value: 50, display: "50" });
    expect(standingStat(entry, "gamesBehind")).toEqual({ value: 0, display: "-" });
  });

  it("matches by name only", () => {
    expect(standingStat(entry, "lasttengames")).toBeNull();
  });

  it("falls back to the type only when asked to", () => {
    expect(standingStatOrType(entry, "lasttengames")?.display).toBe("7-3");
    expect(standingStatOrType(entry, "wins")).toEqual({ value: 50, display: "50" });
  });

  it("answers null for a stat the entry lacks", () => {
    expect(standingStat(entry, "losses")).toBeNull();
  });
});
