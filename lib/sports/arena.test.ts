import { describe, expect, it } from "vitest";

import { getFootballLeague } from "@/lib/data/sports/football";
import { LOL_DATA } from "@/lib/data/sports/lol";
import { NFL_DATA } from "@/lib/data/sports/nfl";
import { F1_DATA } from "@/lib/data/sports/f1";
import type { NewsStory, Team } from "@/types/sports";

import { arenaLeague, arenaViewFrom, arenaViews, matchesOf, newsAbout, standingOf } from "./arena";

const laLiga = getFootballLeague("la-liga");

describe("arenaLeague", () => {
  it("reads a football league as one competition with its table", () => {
    const league = arenaLeague({ sport: "football", league: laLiga, options: [{ id: "la-liga", name: "LaLiga" }] });
    expect(league?.sport).toBe("football");
    expect(league?.league).toBe("la-liga");
    expect(league?.tables).toHaveLength(laLiga.standings.length > 0 ? 1 : 0);
    expect(league?.highlights).toEqual({ sport: "football", league: "la-liga" });
  });

  it("splits a US league's standings into its conferences", () => {
    const league = arenaLeague({ sport: "nfl", data: NFL_DATA });
    expect(league?.tables.map((t) => t.label)).toEqual(["AFC", "NFC"]);
    expect(league?.tables.every((t) => t.rows.every((r) => r.cells.length === t.columns.length))).toBe(true);
  });

  it("reads a LoL region as a competition, the one named or the first", () => {
    const first = arenaLeague({ sport: "lol", data: LOL_DATA })!;
    expect(first.league).toBe(LOL_DATA.splits[0].region);
    expect(first.competitions).toHaveLength(LOL_DATA.splits.length);
    const other = LOL_DATA.splits.at(-1)!;
    expect(arenaLeague({ sport: "lol", data: LOL_DATA }, other.region)?.title).toBe(other.name);
    expect(first.matches.every((m) => typeof m.kickoff === "string")).toBe(true);
  });

  it("has nothing to say about a sport played by individuals", () => {
    expect(arenaLeague({ sport: "f1", data: F1_DATA, news: [] })).toBeNull();
  });
});

describe("arenaViews", () => {
  it("leaves out the sections with nothing in them", () => {
    const league = arenaLeague({ sport: "nfl", data: { ...NFL_DATA, playoffs: [], games: [] } })!;
    const views = arenaViews(league);
    expect(views).toContain("matches");
    expect(views).toContain("teams");
    expect(views).not.toContain("bracket");
    expect(views).not.toContain("news");
    expect(views).not.toContain("videos");
  });

  it("opens on the first section when the address names one that is not there", () => {
    expect(arenaViewFrom("videos", ["matches", "table"])).toBe("matches");
    expect(arenaViewFrom("table", ["matches", "table"])).toBe("table");
    expect(arenaViewFrom(undefined, ["matches", "table"])).toBe("matches");
  });
});

describe("a team's own page", () => {
  const league = arenaLeague({ sport: "nfl", data: NFL_DATA })!;
  const team = league.teams[0];

  it("keeps only the team's games, soonest first", () => {
    const games = matchesOf(league.matches, team.id);
    expect(games.every((m) => m.homeTeamId === team.id || m.awayTeamId === team.id)).toBe(true);
    expect(games.map((m) => m.kickoff)).toEqual([...games.map((m) => m.kickoff)].sort());
  });

  it("finds the table the team is in", () => {
    const standing = standingOf(league.tables, league.tables[1].rows[0].teamId);
    expect(standing?.table.label).toBe("NFC");
    expect(standingOf(league.tables, "nobody")).toBeNull();
  });

  it("picks the stories that name the team", () => {
    const club: Team = { id: "x", name: "Real Madrid", shortName: "Madrid", code: "RMA" };
    const story = (id: string, headline: string, about: string[] = []): NewsStory => ({
      id,
      headline,
      description: null,
      href: "#",
      external: true,
      image: null,
      at: "2026-12-01T00:00:00Z",
      kind: "story",
      about,
    });
    const stories = [story("1", "Real Madrid win again"), story("2", "A quiet week", ["Real Madrid"]), story("3", "Barcelona draw")];
    expect(newsAbout(stories, club).map((s) => s.id)).toEqual(["1", "2"]);
  });
});
