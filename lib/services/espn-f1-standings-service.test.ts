import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { __testing, getF1DashboardStandings } from "./espn-f1-standings-service";

const { stat, teamCode } = __testing;

const entry = (stats: Array<[string, string]>) => ({
  stats: stats.map(([name, displayValue]) => ({ name, displayValue })),
});

describe("stat", () => {
  it("takes the first name that is there", () => {
    // The two tables disagree: a driver's total is `championshipPts` and a
    // constructor's is `points`. Reading one gave the other a column of zeroes.
    expect(stat(entry([["championshipPts", "242"]]), "championshipPts", "points")).toBe(242);
    expect(stat(entry([["points", "425"]]), "points", "championshipPts")).toBe(425);
  });

  it("is zero when neither name is there", () => {
    expect(stat(entry([["rank", "1"]]), "points")).toBe(0);
  });
});

describe("teamCode", () => {
  it("takes three letters from a one-word name", () => {
    // ESPN's `abbreviation` for a constructor is driver initials — Mercedes
    // came back as "LP" — so the name is the only field that describes it.
    expect(teamCode("Mercedes")).toBe("MER");
    expect(teamCode("Ferrari")).toBe("FER");
  });

  it("takes initials from a multi-word one", () => {
    expect(teamCode("Red Bull Racing")).toBe("RBR");
  });

  it("has nothing to say about a missing name", () => {
    expect(teamCode(undefined)).toBeUndefined();
  });
});

describe("teamLogo", () => {
  it("maps the names ESPN actually reports", () => {
    expect(__testing.teamLogo("Mercedes")).toBe("/f1/teams/mercedes.png");
    // ESPN says "Red Bull"; the logo file is named for the full entrant.
    expect(__testing.teamLogo("Red Bull")).toBe("/f1/teams/red-bull-racing.png");
    expect(__testing.teamLogo("Racing Bulls")).toBe("/f1/teams/racing-bulls.png");
    expect(__testing.teamLogo("  aston martin ")).toBe("/f1/teams/aston-martin.png");
  });

  it("gives nothing for a team with no logo published, so the badge falls back", () => {
    // Both joined the grid for 2026 and F1 has published no mark for them.
    expect(__testing.teamLogo("Audi")).toBeUndefined();
    expect(__testing.teamLogo("Cadillac")).toBeUndefined();
    expect(__testing.teamLogo(undefined)).toBeUndefined();
  });

  it("maps the names Jolpica reports too, for the F1 page", () => {
    // Jolpica appends the entry name and calls Racing Bulls "RB".
    expect(__testing.teamLogo("RB F1 Team")).toBe("/f1/teams/racing-bulls.png");
    expect(__testing.teamLogo("Haas F1 Team")).toBe("/f1/teams/haas.png");
    expect(__testing.teamLogo("Alpine F1 Team")).toBe("/f1/teams/alpine.png");
    expect(__testing.teamLogo("Cadillac F1 Team")).toBeUndefined();
  });
});

describe("driverPortraits", () => {
  // ESPN's 2026 standings, trimmed to what the mapper reads.
  const standings = {
    children: [
      {
        name: "Driver Standings",
        standings: {
          entries: [
            {
              athlete: {
                id: "5829",
                displayName: "Kimi Antonelli",
                abbreviation: "ANT",
                flag: { href: "https://a.espncdn.com/i/teamlogos/countries/500/ita.png" },
              },
            },
            { athlete: { displayName: "Nobody Without An Id" } },
          ],
        },
      },
      { name: "Constructor Standings", standings: { entries: [{ team: { displayName: "Mercedes" } }] } },
    ],
  };

  it("carries the race code and the name to match on, and resized pictures", () => {
    expect(__testing.driverPortraits(standings)).toEqual([
      {
        code: "ANT",
        name: "Kimi Antonelli",
        imageUrl:
          "https://a.espncdn.com/combiner/i?img=/i/headshots/rpm/players/full/5829.png&w=96&h=96&scale=crop",
        flagUrl:
          "https://a.espncdn.com/combiner/i?img=/i/teamlogos/countries/500/ita.png&w=96&h=96&scale=crop",
      },
    ]);
  });

  it("is empty when ESPN sends no driver table", () => {
    expect(__testing.driverPortraits({ children: [] })).toEqual([]);
  });
});

describe("the vendored logo files", () => {
  it("exist for every team the map claims one for", () => {
    // The map returning a path proves nothing about the file being there, and
    // a renamed asset would fail silently as a blank badge.
    const teams = ["Mercedes", "Ferrari", "McLaren", "Red Bull", "Racing Bulls",
                   "Alpine", "Haas", "Williams", "Aston Martin"];
    for (const team of teams) {
      const url = __testing.teamLogo(team);
      expect(url, team).toBeDefined();
      expect(existsSync(join(process.cwd(), "public", url!)), url).toBe(true);
    }
  });

  it("are the processed files, not raw downloads from F1's CDN", () => {
    // The design depends on the marks having no background: F1 ships them
    // plated on opaque white, which on the dark card is a row of bright
    // discs. Dropping a fresh download in would bring that back silently.
    //
    // Dimensions are the proxy — every raw F1 asset is exactly 96x96 and
    // ours are trimmed to their bounding box, so none can be. It does not
    // prove the alpha is right, but it catches the one way this regresses.
    for (const team of ["Mercedes", "Ferrari", "Red Bull", "Aston Martin"]) {
      const buf = readFileSync(join(process.cwd(), "public", __testing.teamLogo(team)!));
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect([width, height], team).not.toEqual([96, 96]);
    }
  });
});

describe("getF1DashboardStandings around a new season", () => {
  const STANDINGS = "https://site.api.espn.com/apis/v2/sports/racing/f1/standings";
  const tables = (leader: string, team: string, points: [number, number]) => ({
    children: [
      {
        name: "Driver Standings",
        standings: {
          entries: [
            {
              athlete: { id: "1", displayName: leader, abbreviation: leader.slice(0, 3).toUpperCase() },
              stats: [{ name: "championshipPts", displayValue: String(points[0]) }],
            },
            {
              athlete: { id: "2", displayName: "Second Driver", abbreviation: "SEC" },
              stats: [{ name: "championshipPts", displayValue: String(points[1]) }],
            },
          ],
        },
      },
      {
        name: "Constructor Standings",
        standings: {
          entries: [{ team: { displayName: team }, stats: [{ name: "points", displayValue: String(points[0]) }] }],
        },
      },
    ],
  });
  const unraced = tables("New Leader", "Audi", [0, 0]);

  /** ESPN at `now`, answering each URL from `answers`; a URL not listed is a 500. */
  function espn(now: string, answers: Record<string, unknown>): string[] {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        asked.push(url.replace(STANDINGS, "") || "(default)");
        const body = answers[url.replace(STANDINGS, "")];
        return body ? new Response(JSON.stringify(body), { status: 200 }) : new Response("no", { status: 500 });
      })
    );
    return asked;
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests")))
    );
  });

  it("reads the table as it comes during a season, and calls it nobody's final one", async () => {
    const asked = espn("2026-10-18T12:00:00Z", { "": tables("Lando Norris", "McLaren", [300, 280]) });

    const standings = await getF1DashboardStandings();

    expect(asked).toEqual(["(default)"]);
    expect(standings?.finalOf).toBeUndefined();
    expect(standings?.drivers[0]).toMatchObject({ name: "Lando Norris", points: 300 });
  });

  it("does not take a table with one scorer for an unraced one", async () => {
    // After round one most of the grid is still on zero.
    const asked = espn("2027-03-08T12:00:00Z", { "": tables("Lando Norris", "McLaren", [25, 0]) });

    const standings = await getF1DashboardStandings();

    expect(asked).toEqual(["(default)"]);
    expect(standings?.finalOf).toBeUndefined();
  });

  it("in December, with ESPN already on next season: this year's final table", async () => {
    const asked = espn("2026-12-20T12:00:00Z", {
      "": unraced,
      "?season=2026": tables("Lando Norris", "McLaren", [410, 400]),
      "?season=2025": tables("Max Verstappen", "Red Bull", [437, 400]),
    });

    const standings = await getF1DashboardStandings();

    expect(asked).toEqual(["(default)", "?season=2026"]);
    expect(standings?.finalOf).toBe(2026);
    expect(standings?.drivers[0]).toMatchObject({ name: "Lando Norris", points: 410 });
    expect(standings?.constructors[0]).toMatchObject({ name: "McLaren", points: 410 });
  });

  it("in January, before the first race: tries the new year, then the last one", async () => {
    const asked = espn("2027-01-15T12:00:00Z", {
      "": unraced,
      "?season=2027": unraced,
      "?season=2026": tables("Lando Norris", "McLaren", [410, 400]),
    });

    const standings = await getF1DashboardStandings();

    expect(asked).toEqual(["(default)", "?season=2027", "?season=2026"]);
    expect(standings?.finalOf).toBe(2026);
    expect(standings?.drivers.map((d) => d.name)).toEqual(["Lando Norris", "Second Driver"]);
  });

  it("goes by the UTC year, an hour into it", async () => {
    // Still Dec 31 west of Greenwich.
    const asked = espn("2027-01-01T01:00:00Z", {
      "": unraced,
      "?season=2027": unraced,
      "?season=2026": tables("Lando Norris", "McLaren", [410, 400]),
    });

    expect((await getF1DashboardStandings())?.finalOf).toBe(2026);
    expect(asked).toEqual(["(default)", "?season=2027", "?season=2026"]);
  });

  it("keeps the unraced table, final of nothing, when neither year has points", async () => {
    const asked = espn("2027-01-15T12:00:00Z", { "": unraced, "?season=2027": unraced, "?season=2026": unraced });

    const standings = await getF1DashboardStandings();

    expect(asked).toHaveLength(3);
    expect(standings?.finalOf).toBeUndefined();
    expect(standings?.drivers[0]).toMatchObject({ name: "New Leader", points: 0 });
  });
});
