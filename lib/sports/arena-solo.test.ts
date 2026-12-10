import { describe, expect, it } from "vitest";

import { F1_DATA } from "@/lib/data/sports/f1";
import { NFL_DATA } from "@/lib/data/sports/nfl";
import { SURF_DATA } from "@/lib/data/sports/surf";
import { TENNIS_DATA } from "@/lib/data/sports/tennis";

import { soloSections, soloSport } from "./arena-solo";

describe("soloSport", () => {
  it("reads Formula 1 as its races and both championships", () => {
    const f1 = soloSport({ sport: "f1", data: F1_DATA, news: [] })!;
    expect(f1.eventsLabel).toBe("Races");
    expect(f1.events).toHaveLength(F1_DATA.races.length);
    expect(f1.events.every((race) => race.href?.includes("/sports/v2/f1/races/"))).toBe(true);
    expect(f1.rankings.map((r) => r.id)).toEqual(["drivers", "constructors"]);
  });

  it("links a tournament to its own page", () => {
    const tennis = soloSport({ sport: "tennis", data: TENNIS_DATA })!;
    expect(tennis.events.length).toBeGreaterThan(0);
    expect(tennis.events[0].href).toContain(`/sports/v2/tennis/tournaments/${encodeURIComponent(tennis.events[0].id)}`);
    expect(tennis.rankings[0].rows).toHaveLength(TENNIS_DATA.atp.rankings.length);
  });

  it("gives a surf stop no page, since it has none", () => {
    const surf = soloSport({ sport: "surf", data: SURF_DATA })!;
    expect(surf.events.every((event) => event.href === undefined)).toBe(true);
  });

  it("has nothing to say about a team sport", () => {
    expect(soloSport({ sport: "nfl", data: NFL_DATA })).toBeNull();
  });
});

describe("soloSections", () => {
  it("lists the calendar, each ranking, and the news only when there is some", () => {
    const f1 = soloSport({ sport: "f1", data: F1_DATA, news: [] })!;
    expect(soloSections(f1).map((s) => s.id)).toEqual(["events", "drivers", "constructors"]);
    const bare = soloSections({ ...f1, events: [], rankings: [] });
    expect(bare).toEqual([]);
  });
});
