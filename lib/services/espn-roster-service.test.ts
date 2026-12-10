import { describe, expect, it } from "vitest";

import type { Team } from "@/types/sports";

import { clubKey, listedTeamFor, rosterFrom } from "./espn-roster-service";

const team = (name: string, shortName = name, code = "XXX"): Team => ({ id: name, name, shortName, code });

describe("clubKey", () => {
  it("reads a club the same with or without accents and filler", () => {
    expect(clubKey("Club Atlético de Madrid")).toBe(clubKey("Atletico Madrid"));
    expect(clubKey("FC Barcelona")).toBe("barcelona");
  });
});

describe("listedTeamFor", () => {
  const listed = [
    { id: "83", code: "BAR", names: ["Barcelona"] },
    { id: "1068", code: "ATM", names: ["Atlético Madrid", "Atlético"] },
    { id: "86", code: "RMA", names: ["Real Madrid"] },
  ];

  it("finds a club by its name whatever the provider adds to it", () => {
    expect(listedTeamFor(team("FC Barcelona", "Barça"), listed)?.id).toBe("83");
    expect(listedTeamFor(team("Club Atlético de Madrid", "Atleti"), listed)?.id).toBe("1068");
  });

  it("falls back to the code, and to nothing for a club the list does not have", () => {
    expect(listedTeamFor(team("Los Blancos", "Blancos", "RMA"), listed)?.id).toBe("86");
    expect(listedTeamFor(team("Sevilla", "Sevilla", "SEV"), listed)).toBeNull();
  });
});

describe("rosterFrom", () => {
  it("keeps the groups a sport sends its squad in, each by shirt number", () => {
    const roster = rosterFrom({
      coach: [{ firstName: "Andy", lastName: "Reid" }],
      athletes: [
        {
          position: "offense",
          items: [
            { id: "2", displayName: "Second", jersey: "87" },
            { id: "1", displayName: "First", jersey: "15", position: { displayName: "Quarterback", abbreviation: "QB" } },
          ],
        },
      ],
    });
    expect(roster.coach).toBe("Andy Reid");
    expect(roster.groups).toHaveLength(1);
    expect(roster.groups[0].label).toBe("Offense");
    expect(roster.groups[0].players.map((p) => p.name)).toEqual(["First", "Second"]);
    expect(roster.groups[0].players[0].positionCode).toBe("QB");
  });

  it("groups a flat squad by each player's position", () => {
    const roster = rosterFrom({
      athletes: [
        { id: "1", displayName: "Keeper", position: { displayName: "Goalkeeper" } },
        { id: "2", displayName: "Back", position: { displayName: "Defender" } },
        { id: "3", displayName: "Other back", position: { displayName: "Defender" } },
        { displayName: "No id" },
      ],
    });
    expect(roster.groups.map((g) => [g.label, g.players.length])).toEqual([
      ["Goalkeepers", 1],
      ["Defenders", 2],
    ]);
  });
});
