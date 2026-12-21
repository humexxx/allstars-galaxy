import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const getEspnFootballLeague = vi.fn();
vi.mock("./espn-football-service", async (original) => ({
  ...(await original<typeof import("./espn-football-service")>()),
  getEspnFootballLeague: (...args: unknown[]) => getEspnFootballLeague(...args),
}));

import { clubWords, getTeamDetails, matchClub, rosterFrom, scheduleFrom, type EspnClub } from "./espn-team-service";

const SITE = "https://site.api.espn.com/apis/site/v2/sports";

const side = (homeAway: "home" | "away", id: string, abbreviation: string, displayName: string, score?: unknown) => ({
  homeAway,
  score,
  team: {
    id,
    abbreviation,
    displayName,
    shortDisplayName: displayName.split(" ").at(-1),
    logos: [{ href: `https://a.espncdn.com/i/teamlogos/x/500/${id}.png` }],
  },
});

const event = (
  id: string,
  date: string,
  state: "pre" | "in" | "post",
  competitors: unknown[],
  extra: Record<string, unknown> = {},
  notes: unknown[] = []
) => ({
  id,
  date,
  ...extra,
  competitions: [
    {
      date,
      competitors,
      notes,
      status: {
        displayClock: "67'",
        type: {
          name: state === "post" ? "STATUS_FINAL" : state === "in" ? "STATUS_IN_PROGRESS" : "STATUS_SCHEDULED",
          state,
          shortDetail: state === "post" ? "Final" : state === "in" ? "67'" : "1/3 - 8:00 PM",
          detail: state === "post" ? "Final" : "Live",
        },
      },
    },
  ],
});

const fetchMock = vi.fn();

function answer(routes: Record<string, unknown>): void {
  fetchMock.mockImplementation(async (url: string) => {
    const body = routes[url];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  getEspnFootballLeague.mockReset();
});

describe("rosterFrom", () => {
  it("keeps the NFL's position groups, named, and drops an empty one", () => {
    const groups = rosterFrom(
      {
        athletes: [
          {
            position: "offense",
            items: [
              {
                id: "3139477",
                fullName: "Patrick Mahomes",
                jersey: "15",
                age: 31,
                position: { abbreviation: "QB", name: "Quarterback" },
                birthPlace: { country: "USA" },
                headshot: { href: "https://a.espncdn.com/i/headshots/nfl/players/full/3139477.png" },
              },
            ],
          },
          { position: "specialTeam", items: [{ id: "9", fullName: "Harrison Butker", position: { abbreviation: "PK" } }] },
          { position: "suspended", items: [] },
        ],
      },
      false
    );
    expect(groups.map((g) => g.label)).toEqual(["Offense", "Special teams"]);
    expect(groups[0].players[0]).toEqual({
      id: "3139477",
      name: "Patrick Mahomes",
      jersey: "15",
      position: "QB",
      age: 31,
      country: "USA",
      photo: "https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/3139477.png&w=96&h=96&scale=crop",
    });
    expect(groups[1].players[0]).toMatchObject({ jersey: null, age: null, country: null, photo: null });
  });

  it("lists the NBA's flat roster as one group, skipping an entry with no name", () => {
    const groups = rosterFrom({ athletes: [{ id: "1", fullName: "LeBron James" }, { id: "2" }, "junk"] }, false);
    expect(groups).toEqual([
      { label: "Players", players: [expect.objectContaining({ id: "1", name: "LeBron James" })] },
    ]);
  });

  it("groups a football squad by position, keepers first, by nationality over birthplace", () => {
    const groups = rosterFrom(
      {
        athletes: [
          { id: "3", fullName: "Kylian Mbappé", position: { name: "Forward", abbreviation: "F" }, citizenship: "France" },
          { id: "1", fullName: "Thibaut Courtois", position: { name: "Goalkeeper", abbreviation: "G" }, headshot: null },
          {
            id: "2",
            fullName: "Javier Navarro",
            position: { name: "Goalkeeper", abbreviation: "G" },
            birthPlace: { country: "Argentina" },
            citizenship: "Spain",
          },
          { id: "4", fullName: "Someone", position: { name: "Coach" } },
        ],
      },
      true
    );
    expect(groups.map((g) => [g.label, g.players.map((p) => p.name)])).toEqual([
      ["Goalkeepers", ["Thibaut Courtois", "Javier Navarro"]],
      ["Forwards", ["Kylian Mbappé"]],
      ["Others", ["Someone"]],
    ]);
    expect(groups[0].players[1].country).toBe("Spain");
  });

  it("is empty for a body that is not a roster", () => {
    expect(rosterFrom(null, false)).toEqual([]);
    expect(rosterFrom({ athletes: "nope" }, true)).toEqual([]);
  });
});

describe("matchClub", () => {
  const clubs: EspnClub[] = [
    { id: "86", abbreviation: "RMA", names: ["Real Madrid"] },
    { id: "360", abbreviation: "MAN", names: ["Manchester United"] },
    { id: "361", abbreviation: "NEW", names: ["Newcastle United"] },
    { id: "110", abbreviation: "INT", names: ["Internazionale"] },
    { id: "1068", abbreviation: "ATM", names: ["Atlético Madrid"] },
  ];

  it("finds a club by its words, its code, or one name inside the other", () => {
    expect(matchClub(clubs, { teamId: "real-madrid", name: "Real Madrid CF", shortName: "Real Madrid" })).toBe("86");
    expect(matchClub(clubs, { teamId: "man-united", name: "Manchester United FC", shortName: "Man United", code: "MUN" })).toBe("360");
    expect(matchClub(clubs, { teamId: "inter", name: "FC Internazionale Milano", shortName: "Inter" })).toBe("110");
    expect(matchClub(clubs, { teamId: "atleti", name: "Club Atlético de Madrid", shortName: "Atleti", code: "ATM" })).toBe("1068");
  });

  it("takes no club when a word matches two, or none", () => {
    expect(matchClub(clubs, { teamId: "united", shortName: "United" })).toBeNull();
    expect(matchClub(clubs, { teamId: "girona", name: "Girona FC", code: "GIR" })).toBeNull();
  });

  it("drops accents and the words every club has", () => {
    expect(clubWords("Club Atlético de Madrid")).toEqual(["atletico", "madrid"]);
    expect(clubWords("Paris Saint-Germain FC")).toEqual(["paris", "saint", "germain"]);
    // Letters NFD keeps whole: Bodø is ESPN's Bodo, København its Kobenhavn.
    expect(clubWords("FK Bodø/Glimt")).toEqual(["fk", "bodo", "glimt"]);
    expect(clubWords("FC København")).toEqual(["kobenhavn"]);
  });
});

describe("scheduleFrom", () => {
  it("reads a game once across reads, its sides by the app's ids, a live football minute", () => {
    const idOf = (t: Record<string, unknown>): string | null => (t.id === "86" ? "real-madrid" : `espn-${String(t.id)}`);
    const live = event("1", "2026-12-20T20:00Z", "in", [side("home", "86", "RMA", "Real Madrid", "2"), side("away", "83", "BAR", "Barcelona", "1")], {
      league: { abbreviation: "LALIGA", name: "Spanish LALIGA" },
    });
    const parsed = scheduleFrom([{ events: [live] }, { events: [live] }], idOf, null);
    expect(parsed.matches).toEqual([
      {
        id: "1",
        homeTeamId: "real-madrid",
        awayTeamId: "espn-83",
        homeScore: 2,
        awayScore: 1,
        kickoff: "2026-12-20T20:00:00.000Z",
        status: "live",
        stageLabel: "LALIGA",
        minute: 67,
      },
    ]);
    expect(parsed.teams.map((t) => t.id)).toEqual(["real-madrid", "espn-83"]);
  });

  it("reads a shootout from inside the score, where a team's schedule keeps it", () => {
    const home = { ...side("home", "86", "RMA", "Real Madrid"), score: { value: 1, displayValue: "1", shootoutScore: 2 } };
    const away = { ...side("away", "83", "BAR", "Barcelona"), score: { value: 1, displayValue: "1", shootoutScore: 4 } };
    const game = event("3", "2026-12-01T20:00Z", "post", [home, away]);
    const status = (game.competitions[0] as { status: { type: { name: string; shortDetail: string } } }).status;
    status.type.name = "STATUS_FINAL_PEN";
    status.type.shortDetail = "FT-Pens";
    const [match] = scheduleFrom([{ events: [game] }], (t) => String(t.id), null).matches;
    expect(match).toMatchObject({ status: "pen", homeScore: 1, awayScore: 1, penalties: { home: 2, away: 4 } });
  });

  it("skips a game with a side nobody has won yet", () => {
    const tbd = event("2", "2027-01-10T20:00Z", "pre", [side("home", "1", "TBD", "TBD"), side("away", "2", "KC", "Kansas City Chiefs")]);
    expect(scheduleFrom([{ events: [tbd] }], (t) => (t.abbreviation === "TBD" ? null : "kc"), "nfl").matches).toEqual([]);
  });
});

describe("getTeamDetails", () => {
  it("between seasons, reads the one just finished too, so the sheet still has results", async () => {
    const next = event("20", "2027-03-27T20:00Z", "pre", [side("home", "29", "ARI", "Arizona Diamondbacks"), side("away", "19", "LAD", "Los Angeles Dodgers")]);
    const played = event("21", "2026-09-27T20:00Z", "post", [side("home", "29", "ARI", "Arizona Diamondbacks", { value: 5 }), side("away", "26", "SF", "San Francisco Giants", { value: 3 })]);
    answer({
      [`${SITE}/baseball/mlb/teams/ari/roster`]: { athletes: [] },
      [`${SITE}/baseball/mlb/teams/ari/schedule`]: { requestedSeason: { year: 2027 }, events: [next] },
      [`${SITE}/baseball/mlb/teams/ari/schedule?season=2026`]: { events: [played] },
    });

    const details = await getTeamDetails({ sport: "mlb", teamId: "ari" });

    expect(details.matches.map((m) => m.id)).toEqual(["21", "20"]);
  });

  it("reads an NBA team under ESPN's own abbreviation, names its games by balldontlie's, newest results and next games", async () => {
    const games = [
      event("10", "2026-12-18T02:00Z", "post", [side("home", "9", "GS", "Golden State Warriors", { value: 120, displayValue: "120" }), side("away", "13", "LAL", "Los Angeles Lakers", { value: 110 })], {
        seasonType: { type: 2, name: "Regular Season" },
      }),
      event(
        "11",
        "2026-12-26T02:00Z",
        "pre",
        [side("home", "3", "NO", "New Orleans Pelicans"), side("away", "9", "GS", "Golden State Warriors")],
        { seasonType: { type: 2, name: "Regular Season" } },
        [{ headline: "NBA Cup" }]
      ),
    ];
    answer({
      [`${SITE}/basketball/nba/teams/gs/roster`]: { athletes: [{ id: "1", fullName: "Stephen Curry", jersey: "30" }] },
      [`${SITE}/basketball/nba/teams/gs/schedule`]: { events: games },
    });

    const details = await getTeamDetails({ sport: "nba", teamId: "GSW" });

    expect(details.team).toMatchObject({ id: "GSW", name: "Golden State Warriors", code: "GS" });
    expect(details.groups[0].players[0]).toMatchObject({ name: "Stephen Curry", jersey: "30" });
    expect(details.matches.map((m) => [m.id, m.homeTeamId, m.awayTeamId, m.homeScore, m.awayScore, m.stageLabel])).toEqual([
      ["10", "GSW", "LAL", 120, 110, "NBA"],
      ["11", "NOP", "GSW", null, null, "NBA · NBA Cup"],
    ]);
    expect(details.matches[0].statusText).toEqual({ short: "Final", spoken: "Final" });
    expect(details.teams.map((t) => t.id).sort()).toEqual(["LAL", "NOP"]);
    // The postseason's schedule was asked for and missing: nothing lost.
    expect(fetchMock).toHaveBeenCalledWith(`${SITE}/basketball/nba/teams/gs/schedule?seasontype=3`, expect.anything());
  });

  it("finds a football-data club in ESPN's list of the league, then reads every competition", async () => {
    answer({
      [`${SITE}/soccer/esp.1/teams`]: {
        sports: [{ leagues: [{ teams: [{ team: { id: "86", abbreviation: "RMA", displayName: "Real Madrid" } }, { team: { id: "83", abbreviation: "BAR", displayName: "Barcelona" } }] }] }],
      },
      [`${SITE}/soccer/esp.1/teams/86/roster`]: { athletes: [{ id: "1", fullName: "Thibaut Courtois", position: { name: "Goalkeeper" } }] },
      [`${SITE}/soccer/all/teams/86/schedule`]: {
        events: [
          event("1", "2026-12-09T20:00Z", "post", [side("home", "86", "RMA", "Real Madrid", "3"), side("away", "11", "PSV", "PSV Eindhoven", "1")], {
            league: { abbreviation: "UEFA Champions League" },
          }),
        ],
      },
      [`${SITE}/soccer/all/teams/86/schedule?fixture=true`]: {
        events: [
          event("2", "2027-01-03T15:15Z", "pre", [side("home", "86", "RMA", "Real Madrid"), side("away", "83", "BAR", "Barcelona")], {
            league: { abbreviation: "LALIGA" },
          }),
        ],
      },
    });

    const details = await getTeamDetails({
      sport: "football",
      league: "la-liga",
      teamId: "real-madrid",
      name: "Real Madrid CF",
      shortName: "Real Madrid",
      code: "RMA",
    });

    expect(details.unresolved).toBeUndefined();
    expect(details.team).toMatchObject({ id: "real-madrid", name: "Real Madrid CF", shortName: "Real Madrid" });
    expect(details.groups).toEqual([{ label: "Goalkeepers", players: [expect.objectContaining({ name: "Thibaut Courtois" })] }]);
    expect(details.matches.map((m) => [m.homeTeamId, m.awayTeamId, m.stageLabel, m.status])).toEqual([
      ["real-madrid", "espn-11", "UEFA Champions League", "ft"],
      ["real-madrid", "espn-83", "LALIGA", "scheduled"],
    ]);
    expect(getEspnFootballLeague).not.toHaveBeenCalled();
  });

  it("says so when the club is not in ESPN's list, reading nothing else", async () => {
    answer({ [`${SITE}/soccer/eng.1/teams`]: { sports: [{ leagues: [{ teams: [{ team: { id: "1", displayName: "Arsenal" } }] }] }] } });
    const details = await getTeamDetails({ sport: "football", league: "premier-league", teamId: "girona", name: "Girona FC" });
    expect(details).toEqual({
      team: { id: "girona", name: "Girona FC", shortName: "Girona FC", code: "GIRONA" },
      groups: [],
      matches: [],
      teams: [],
      unresolved: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("takes an ESPN league's club by its own number, and asks for this year's results", async () => {
    getEspnFootballLeague.mockResolvedValue({ providerTeamIds: { alajuelense: "2057" } });
    answer({
      [`${SITE}/soccer/crc.1/teams/2057/roster`]: { athletes: [] },
      [`${SITE}/soccer/all/teams/2057/schedule?season=2026`]: {
        events: [
          event("5", "2026-12-14T02:00Z", "post", [side("home", "2057", "ALA", "Alajuelense", "2"), side("away", "2058", "SAP", "Saprissa", "0")], {
            league: { abbreviation: "Liga FPD" },
          }),
        ],
      },
      [`${SITE}/soccer/all/teams/2057/schedule?fixture=true`]: { events: [] },
    });

    const details = await getTeamDetails({ sport: "football", league: "costa-rica", teamId: "alajuelense" }, new Date("2026-12-21T12:00:00Z"));

    expect(getEspnFootballLeague).toHaveBeenCalledWith("costa-rica");
    expect(details.matches.map((m) => [m.homeTeamId, m.stageLabel])).toEqual([["alajuelense", "Liga FPD"]]);
    expect(details.groups).toEqual([]);
  });

  it("throws when neither the roster nor the schedule answers", async () => {
    answer({});
    await expect(getTeamDetails({ sport: "nhl", teamId: "uta" })).rejects.toThrow(/no roster or schedule/);
    expect(fetchMock).toHaveBeenCalledWith(`${SITE}/hockey/nhl/teams/uta/roster`, expect.anything());
  });
});
