import { afterEach, describe, expect, it, vi } from "vitest";

// All DB chains in sports-service.ts terminate with await — the chainable mock
// returns `this` for builder methods and a thenable for the terminal one.
// Setting `select`/`insert`/`delete` per-test lets us inspect call args while
// controlling the resolved value.
const selectChain = {
  from: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
};
const insertChain = {
  values: vi.fn(),
  onConflictDoNothing: vi.fn(),
};
const deleteChain = {
  where: vi.fn(),
};

// The feeds' rate limiters wait on the clock, which some tests here freeze.
vi.mock("./upstream", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream")>()),
  rateLimiter: () => async (): Promise<void> => {},
}));

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

import { db } from "@/db";
import { getFootballLeague } from "@/lib/data/sports/football";
import { WORLD_CUP_DATA } from "@/lib/data/sports/world-cup";
import type { BracketMatch, BracketRound, DashboardMatch, DashboardSportCard, LolData, LolMatch, LolRegion, LolSplit, Match, RacquetData, RacquetTournament, SurfData, SurfEvent, SwissMatch, SwissStage, Team } from "@/types/sports";

import gamesOct18 from "./__fixtures__/balldontlie-nba-games-2026-10-18.json";
import { fakeLolesports } from "./__fixtures__/lolesports";
import {
  __testing,
  getDashboardSportCard,
  listUserFavoriteSportIds,
  listUserFavoriteSports,
  listUserSportsFavorites,
  getSportTeamFilter,
  setSportCompetition,
  setSportFavorite,
  setSportTeamFilter,
} from "./sports-service";

const dbMock = vi.mocked(db, true);

afterEach(() => {
  vi.clearAllMocks();
});

// ---------- Helpers ----------

function mockSelect(rows: unknown[]) {
  const thenable = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockResolvedValue(rows),
  };
  dbMock.select.mockReturnValue(thenable as never);
  selectChain.from = thenable.from;
  selectChain.where = thenable.where;
  selectChain.orderBy = thenable.orderBy;
  return thenable;
}

function mockInsert() {
  const thenable = {
    values: vi.fn().mockReturnThis(),
    onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
  };
  dbMock.insert.mockReturnValue(thenable as never);
  insertChain.values = thenable.values;
  insertChain.onConflictDoNothing = thenable.onConflictDoNothing;
  return thenable;
}

function mockUpdate(rows: unknown[]) {
  const thenable = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(rows),
  };
  dbMock.update.mockReturnValue(thenable as never);
  return thenable;
}

function mockDelete() {
  const thenable = {
    where: vi.fn().mockResolvedValue(undefined),
  };
  dbMock.delete.mockReturnValue(thenable as never);
  deleteChain.where = thenable.where;
  return thenable;
}

const USER_ID = "00000000-0000-0000-0000-000000000001";

// ---------- listUserSportsFavorites / listUserFavoriteSportIds ----------

describe("listUserSportsFavorites", () => {
  it("queries by userId and returns rows in creation order", async () => {
    const rows = [
      { id: "a", userId: USER_ID, sportId: "football", createdAt: new Date() },
      { id: "b", userId: USER_ID, sportId: "nba", createdAt: new Date() },
    ];
    const chain = mockSelect(rows);

    const result = await listUserSportsFavorites(USER_ID);

    expect(result).toEqual(rows);
    expect(dbMock.select).toHaveBeenCalledOnce();
    expect(chain.from).toHaveBeenCalledOnce();
    expect(chain.where).toHaveBeenCalledOnce();
    expect(chain.orderBy).toHaveBeenCalledOnce();
  });
});

describe("listUserFavoriteSports", () => {
  it("carries each favourite's championship, null where none is set", async () => {
    mockSelect([
      { id: "a", userId: USER_ID, sportId: "lol", competition: "lck", createdAt: new Date() },
      { id: "b", userId: USER_ID, sportId: "nba", competition: null, createdAt: new Date() },
    ]);

    await expect(listUserFavoriteSports(USER_ID)).resolves.toEqual([
      { sportId: "lol", competition: "lck" },
      { sportId: "nba", competition: null },
    ]);
  });
});

describe("listUserFavoriteSportIds", () => {
  it("projects rows down to sportId strings", async () => {
    mockSelect([
      { id: "a", userId: USER_ID, sportId: "football", createdAt: new Date() },
      { id: "b", userId: USER_ID, sportId: "f1", createdAt: new Date() },
    ]);

    const ids = await listUserFavoriteSportIds(USER_ID);

    expect(ids).toEqual(["football", "f1"]);
  });

  it("returns an empty array when the user has no favourites", async () => {
    mockSelect([]);
    await expect(listUserFavoriteSportIds(USER_ID)).resolves.toEqual([]);
  });
});

// ---------- setSportFavorite ----------

describe("setSportFavorite", () => {
  it("upserts via insert + onConflictDoNothing when isFavorite=true", async () => {
    const chain = mockInsert();

    await setSportFavorite(USER_ID, "football", true);

    expect(dbMock.insert).toHaveBeenCalledOnce();
    expect(chain.values).toHaveBeenCalledWith({ userId: USER_ID, sportId: "football" });
    // The conflict target must scope by (userId, sportId) so we cannot dedupe
    // across users — the implementation passes a target object; we only assert
    // that it was called with one.
    expect(chain.onConflictDoNothing).toHaveBeenCalledOnce();
    expect(dbMock.delete).not.toHaveBeenCalled();
  });

  it("deletes the row when isFavorite=false", async () => {
    const chain = mockDelete();

    await setSportFavorite(USER_ID, "football", false);

    expect(dbMock.delete).toHaveBeenCalledOnce();
    expect(chain.where).toHaveBeenCalledOnce();
    expect(dbMock.insert).not.toHaveBeenCalled();
  });
});

// ---------- setSportCompetition ----------

describe("setSportCompetition", () => {
  it("updates only the caller's favourite row for that sport and hands it back", async () => {
    const row = { id: "a", userId: USER_ID, sportId: "lol", competition: "lck", createdAt: new Date() };
    const chain = mockUpdate([row]);

    await expect(setSportCompetition(USER_ID, "lol", "lck")).resolves.toEqual(row);

    expect(dbMock.update).toHaveBeenCalledOnce();
    expect(chain.set).toHaveBeenCalledWith({ competition: "lck" });
    expect(chain.where).toHaveBeenCalledOnce();
    // Never an insert: a card, and so a choice, exists only for a favourite.
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("stores null for the card's own pick", async () => {
    const chain = mockUpdate([{ id: "a" }]);

    await setSportCompetition(USER_ID, "lol", null);

    expect(chain.set).toHaveBeenCalledWith({ competition: null });
  });

  it("is null when the sport is not one of the caller's favourites", async () => {
    mockUpdate([]);

    await expect(setSportCompetition(USER_ID, "lol", "lck")).resolves.toBeNull();
  });
});

// ---------- team filters ----------

describe("getSportTeamFilter", () => {
  function mockFilterRow(rows: unknown[]) {
    const chain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(rows),
    };
    dbMock.select.mockReturnValue(chain as never);
    return chain;
  }

  it("hands back the teams last picked in that list", async () => {
    const chain = mockFilterRow([{ teamIds: ["arsenal", "chelsea"] }]);

    await expect(
      getSportTeamFilter(USER_ID, { sportId: "football", competition: "premier-league" })
    ).resolves.toEqual(["arsenal", "chelsea"]);
    expect(chain.where).toHaveBeenCalledOnce();
    expect(chain.limit).toHaveBeenCalledWith(1);
  });

  it("is every team, [], when nothing is remembered", async () => {
    mockFilterRow([]);

    await expect(getSportTeamFilter(USER_ID, { sportId: "nba", competition: "nba" })).resolves.toEqual([]);
  });
});

describe("setSportTeamFilter", () => {
  function mockUpsert(rows: unknown[]) {
    const chain = {
      values: vi.fn().mockReturnThis(),
      onConflictDoUpdate: vi.fn().mockReturnThis(),
      returning: vi.fn().mockResolvedValue(rows),
    };
    dbMock.insert.mockReturnValue(chain as never);
    return chain;
  }

  it("upserts the caller's row for that list, each team once, in the order picked", async () => {
    const row = { id: "f", teamIds: ["chelsea", "arsenal"] };
    const chain = mockUpsert([row]);

    await expect(
      setSportTeamFilter(USER_ID, { sportId: "football", competition: "premier-league" }, [
        "chelsea",
        "arsenal",
        "chelsea",
      ])
    ).resolves.toEqual(row);

    expect(chain.values).toHaveBeenCalledWith({
      userId: USER_ID,
      sportId: "football",
      competition: "premier-league",
      teamIds: ["chelsea", "arsenal"],
    });
    const [conflict] = chain.onConflictDoUpdate.mock.calls[0];
    expect(conflict.target).toHaveLength(3);
    expect(conflict.set.teamIds).toEqual(["chelsea", "arsenal"]);
    expect(conflict.set.updatedAt).toBeInstanceOf(Date);
    expect(dbMock.delete).not.toHaveBeenCalled();
  });

  it("deletes the row for every team rather than keep an empty one", async () => {
    const chain = mockDelete();

    await expect(setSportTeamFilter(USER_ID, { sportId: "nfl", competition: "nfl" }, [])).resolves.toBeNull();

    expect(chain.where).toHaveBeenCalledOnce();
    expect(dbMock.insert).not.toHaveBeenCalled();
  });
});

// ---------- getDashboardSportsSummary ----------

describe("getDashboardSportCard", () => {
  const nbaTeam = (id: number, name: string, abbreviation: string) => ({
    id,
    full_name: `${name} full`,
    name,
    abbreviation,
    conference: "East",
  });
  const nbaGame = (id: number, state: string, home: number, visitor: number) => ({
    id,
    date: "2026-10-20",
    datetime: "2026-10-20T23:00:00Z",
    season: 2026,
    status: state === "final" ? "Final" : "2026-10-20T23:00:00Z",
    status_state: state,
    postseason: false,
    postponed: false,
    home_team_score: home,
    visitor_team_score: visitor,
    home_team: nbaTeam(20, "Knicks", "NYK"),
    visitor_team: nbaTeam(2, "Celtics", "BOS"),
  });
  /**
   * The NBA's feeds on a fixed day: balldontlie's page, and ESPN answering
   * with no table and no preseason.
   */
  async function withNbaGames<T>(
    games: unknown[],
    run: () => Promise<T>,
    now = new Date(2026, 9, 21, 12)
  ): Promise<T> {
    vi.stubEnv("BALLDONTLIE_API_KEY", "test-key");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          new Response(JSON.stringify(url.includes("api.balldontlie.io") ? { data: games } : {}), {
            status: 200,
          })
        )
      )
    );
    try {
      return await run();
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests")))
      );
    }
  }

  it("has no card for F1, which owns its own, or for sports it does not know", async () => {
    await expect(getDashboardSportCard("f1")).resolves.toBeNull();
    await expect(getDashboardSportCard("totally-unknown" as never)).resolves.toBeNull();
  });

  it("gives football the Champions League's featured match, what follows and its table", async () => {
    const card = (await getDashboardSportCard("football"))!;

    expect(card).toMatchObject({ sportId: "football", label: "Football", emoji: "⚽" });
    expect(card.context).toMatch(/Champions League/);
    expect(card.featured).toBeDefined();
    // Stepped through in the lead box rather than listed under it.
    expect(card.following!.length).toBeLessThanOrEqual(4);
    expect(card.matches).toEqual([]);
    expect(card.tables.map((t) => t.id)).toEqual(["table"]);
    expect(card.tables[0].rows).toHaveLength(5);
    expect(card.tables[0].rows[0]).toMatchObject({ position: 1, value: expect.stringMatching(/ pts$/) });
  });

  it("gives football, the NBA and the NFL their latest ESPN news, and no clips", async () => {
    const article = (id: number, type: string, headline: string) => ({
      id,
      type,
      headline,
      published: `2026-10-24T0${id}:00:00Z`,
      images: [{ type: "header", url: `https://a.espncdn.com/photo/${id}.jpg`, width: 600 }],
      // No sport's desk: one wire serves all three here, and a story filed
      // under another sport's is dropped.
      links: { web: { href: `https://www.espn.com/espn/story/_/id/${id}` } },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("site.api.espn.com") && url.includes("/news")
          ? new Response(
              JSON.stringify({
                articles: [
                  article(1, "HeadlineNews", "Giannis stays hot"),
                  article(2, "Media", "Game Highlights"),
                  article(3, "Recap", "Lakers past Clippers"),
                ],
              }),
              { status: 200 }
            )
          : Promise.reject(new Error("fetch is disabled in unit tests"))
      )
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const sport of ["football", "nba", "nfl"] as const) {
        const card = (await getDashboardSportCard(sport))!;
        expect(card.news?.map((n) => n.headline)).toEqual(["Lakers past Clippers", "Giannis stays hot"]);
      }
    } finally {
      vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests"))));
    }
  });

  it("gives the NBA both conferences, each a W–L table", async () => {
    const card = (await getDashboardSportCard("nba"))!;

    expect(card.tables.map((t) => t.label)).toEqual(["East", "West"]);
    for (const table of card.tables) {
      expect(table.rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 5]);
      expect(table.rows[0].value).toMatch(/^\d+–\d+$/);
    }
    expect(card.note).toBeUndefined();
  });

  it("puts last season's champion where the NBA's table will be, until the opener", async () => {
    const card = await withNbaGames(
      gamesOct18.data,
      () => getDashboardSportCard("nba"),
      new Date(2026, 9, 18, 12)
    );

    expect(card?.context).toBe("Season 2026–27");
    expect(card?.tables).toEqual([]);
    expect(card?.note).toEqual({
      title: "2025–26 champions",
      text: "New York Knicks, 4–1 over San Antonio",
      when: { label: "Tips off", startsAt: "2026-10-20T19:00:00.000Z" },
    });
    // The opener leads the card; June's finals are last season's.
    expect(card?.featured).toMatchObject({ status: "upcoming", home: { code: "DET" }, away: { code: "BOS" } });
  });

  it("says when the NBA's table starts when last season's finals are not on the page", async () => {
    const openers = gamesOct18.data.filter((g) => g.season === 2026);
    const card = await withNbaGames(openers, () => getDashboardSportCard("nba"), new Date(2026, 9, 18, 12));

    expect(card?.note).toEqual({
      title: "Standings start with the opener",
      when: { label: "Tips off", startsAt: "2026-10-20T19:00:00.000Z" },
    });
  });

  it("has no NBA note from the opener on", async () => {
    const card = await withNbaGames([nbaGame(1, "final", 110, 102)], () => getDashboardSportCard("nba"));
    expect(card?.note).toBeUndefined();
  });

  it("steps through the four games after the featured one, soonest first", async () => {
    const at = (id: number, hour: number) => {
      const datetime = `2026-10-22T0${hour}:00:00Z`;
      return { ...nbaGame(id, "scheduled", 0, 0), date: "2026-10-22", datetime, status: datetime };
    };
    const games = [at(5, 5), at(1, 1), at(7, 7), at(3, 3), at(2, 2), at(6, 6), at(4, 4)];
    const card = (await withNbaGames(games, () => getDashboardSportCard("nba")))!;

    const hours = [card.featured!, ...card.following!].map((m) => new Date(m.startsAt).getUTCHours());
    expect(hours).toEqual([1, 2, 3, 4, 5]);
    expect(card.matches).toEqual([]);
  });

  it("steps through the day's games in the order they are played, the results first", async () => {
    const at = (id: number, state: string, hour: number) => {
      const datetime = `2026-10-21T0${hour}:00:00Z`;
      return { ...nbaGame(id, state, 50, 40), date: "2026-10-21", datetime, status: state === "final" ? "Final" : datetime };
    };
    const busy = (await withNbaGames(
      [at(1, "scheduled", 9), at(2, "in", 1), at(3, "in", 2), at(4, "final", 0)],
      () => getDashboardSportCard("nba")
    ))!;
    expect([busy.featured!, ...busy.following!].map((m) => m.status)).toEqual(["result", "live", "live", "upcoming"]);

    const over = (await withNbaGames(
      [at(1, "final", 1), at(2, "final", 3), at(3, "final", 2)],
      () => getDashboardSportCard("nba")
    ))!;
    const hours = [over.featured!, ...over.following!].map((m) => new Date(m.startsAt).getUTCHours());
    expect(hours).toEqual([1, 2, 3]);
  });

  it("reads the NBA from the live feed, not the fixture", async () => {
    const card = await withNbaGames([nbaGame(1, "scheduled", 0, 0)], () => getDashboardSportCard("nba"));

    expect(card?.featured).toMatchObject({
      status: "upcoming",
      home: { name: "Knicks", score: null },
      away: { name: "Celtics", score: null },
    });
  });

  it("marks the winner of a finished game, and nobody's before it is played", async () => {
    const card = await withNbaGames([nbaGame(1, "final", 110, 102)], () => getDashboardSportCard("nba"));

    expect(card?.featured).toMatchObject({
      status: "result",
      home: { name: "Knicks", score: 110, winner: true },
      away: { name: "Celtics", score: 102, winner: false },
    });
  });

  it("gives tennis its tournament and the ATP's rankings, with flags for the players", async () => {
    const card = (await getDashboardSportCard("tennis"))!;

    expect(card.featured).toBeUndefined();
    expect(card.context).toBe("ATP");
    expect(card.tables.map((t) => t.label)).toEqual(["Rankings"]);
    expect(card.tables[0].rows[0]).toMatchObject({ position: 1, flagEmoji: expect.any(String) });
    expect(card.tables[0].rows[0].code).toBeUndefined();
  });

  it("offers football's leagues, the Champions League shown when none is chosen", async () => {
    const card = (await getDashboardSportCard("football"))!;

    expect(card.competitions).toEqual({
      value: "uefa-champions-league",
      options: [
        { id: "uefa-champions-league", label: "UEFA Champions League" },
        { id: "la-liga", label: "LaLiga" },
        { id: "premier-league", label: "Premier League" },
        { id: "serie-a", label: "Serie A" },
        { id: "ligue-1", label: "Ligue 1" },
        { id: "bundesliga", label: "Bundesliga" },
        { id: "mls", label: "Major League Soccer" },
        { id: "costa-rica", label: "Primera División de Costa Rica" },
        { id: "concacaf-champions-cup", label: "Concacaf Champions Cup" },
        { id: "concacaf-central-american-cup", label: "Concacaf Central American Cup" },
        { id: "world-cup", label: "FIFA World Cup 2026" },
      ],
    });
  });

  it("reads the league football's card is set to", async () => {
    const card = (await getDashboardSportCard("football", "la-liga"))!;

    expect(card.context).toBe(getFootballLeague("la-liga").league.name);
    expect(card.competitions?.value).toBe("la-liga");
    expect(card.tables[0].rows).toHaveLength(5);
  });

  it("gives MLS a table a conference, East and West", async () => {
    const card = (await getDashboardSportCard("football", "mls"))!;

    expect(card.context).toBe("Major League Soccer");
    expect(card.competitions?.value).toBe("mls");
    expect(card.tables.map((t) => t.label)).toEqual(["East", "West"]);
    expect(card.tables[0].rows[0]).toMatchObject({ position: 1, name: "Nashville", value: "70 pts" });
    expect(card.tables[1].rows).toHaveLength(5);
  });

  it("reads Costa Rica's one table", async () => {
    const card = (await getDashboardSportCard("football", "costa-rica"))!;

    expect(card.tables.map((t) => t.label)).toEqual(["Table"]);
    expect(card.tables[0].rows[0]).toMatchObject({ position: 1, name: "Saprissa" });
  });

  it("reads the World Cup from its own feed", async () => {
    const card = (await getDashboardSportCard("football", "world-cup"))!;

    expect(card.context).toBe(WORLD_CUP_DATA.league.name);
    expect(card.competitions?.value).toBe("world-cup");
    expect(card.featured).toBeDefined();
  });

  it("falls back to the Champions League for a league football no longer offers", async () => {
    const card = (await getDashboardSportCard("football", "eredivisie"))!;

    expect(card.context).toMatch(/Champions League/);
    expect(card.competitions?.value).toBe("uefa-champions-league");
  });

  it("offers no tour to pick for tennis or padel, whatever is stored: men only", async () => {
    // A favourite set to the WTA or the women's draw before they were dropped.
    const tennis = (await getDashboardSportCard("tennis", "wta"))!;
    const padel = (await getDashboardSportCard("padel", "women"))!;

    expect(tennis.competitions).toBeUndefined();
    expect(tennis.tables[0].rows[0].name).not.toBe("I. Świątek");
    expect(padel.competitions).toBeUndefined();
    expect(padel.context).toBe("Premier Padel");
    expect(padel.tables.map((t) => t.label)).toEqual(["Rankings"]);
  });

  it("offers no choice for the NBA, whatever is stored", async () => {
    const card = (await getDashboardSportCard("nba", "east"))!;

    expect(card.competitions).toBeUndefined();
    expect(card.tables.map((t) => t.label)).toEqual(["East", "West"]);
  });

  it("features LoL's first match in display order and lists the next ones", async () => {
    const card = (await getDashboardSportCard("lol"))!;

    expect(card.featured).toBeDefined();
    expect(card.featured?.label).toMatch(/BO[135]$/);
    expect(card.matches.length).toBeLessThanOrEqual(4);
  });
});

describe("the LoL card across a season", () => {
  async function lolCardOn(now: string, competition: string | null = null): Promise<DashboardSportCard> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    vi.stubGlobal("fetch", vi.fn(fakeLolesports(now)));
    return (await getDashboardSportCard("lol", competition))!;
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests")))
    );
  });

  const line = (m: DashboardMatch) => `${m.home.code} v ${m.away.code} ${m.status}`;
  const table = (card: DashboardSportCard) =>
    card.tables.map((t) => ({ label: t.label, rows: t.rows.map((r) => `${r.name} ${r.value}`) }));

  it("during the Swiss stage: yesterday's results and the next games in the box, and the stage by record", async () => {
    const card = await lolCardOn("2026-10-23T23:00:00Z");

    expect(card.context).toBe("Worlds 2026 · Swiss");
    // The latest three of yesterday's and today's, then two still to come, in the order played.
    expect([card.featured!, ...card.following!].map(line)).toEqual([
      "FNC v CFO result",
      "MKOI v KT result",
      "100T v BLG result",
      "T1 v FLY upcoming",
      "AL v HLE upcoming",
    ]);
    expect(card.matches).toEqual([]);
    expect(card.tables).toEqual([]);
    // Best record first; the teams yet to play their first series are on 0–0.
    expect(card.swiss!.pools.map((p) => [p.label, p.teams.map((t) => t.code)])).toEqual([
      ["1–0", ["TSW", "CFO", "KT", "100T"]],
      ["0–0", ["T1", "FLY", "AL", "HLE", "TES", "G2", "PSG", "GEN"]],
      ["0–1", ["VKS", "FNC", "MKOI", "BLG"]],
    ]);
  });

  it("puts those through and those out on a row each, the rest by record", () => {
    const played = (id: string, home: string, away: string, winner: string | null): SwissMatch => ({
      id,
      homeTeamId: home,
      awayTeamId: away,
      winnerTeamId: winner,
      status: winner ? "ft" : "scheduled",
    });
    const stage: SwissStage = {
      winsToAdvance: 2,
      lossesToExit: 2,
      rounds: [
        [{ wins: 0, losses: 0, matches: [played("1", "A", "B", "A"), played("2", "C", "D", "C"), played("3", "E", "F", null)] }],
        [
          { wins: 1, losses: 0, matches: [played("4", "A", "C", "A")] },
          { wins: 0, losses: 1, matches: [played("5", "B", "D", "B")] },
        ],
      ],
      exits: [
        { wins: 2, losses: 0, advanced: true, slots: 1, teamIds: ["A"] },
        { wins: 0, losses: 2, advanced: false, slots: 1, teamIds: [] },
      ],
    };
    const swiss = __testing.lolSwiss({ swiss: stage } as LolSplit, new Map());
    expect(swiss!.pools.map((p) => [p.label, p.outcome, p.teams.map((t) => t.name)])).toEqual([
      ["Through", "through", ["A"]],
      ["1–1", undefined, ["B", "C"]],
      ["0–0", undefined, ["E", "F"]],
      ["Out", "out", ["D"]],
    ]);
  });

  it("through the knockouts: no stale Swiss stage, the latest result and the games still to come", async () => {
    const card = await lolCardOn("2026-11-04T12:00:00Z");

    expect(card.context).toBe("Worlds 2026 · Quarterfinals");
    expect(card.tables).toEqual([]);
    expect(card.swiss).toBeUndefined();
    // The knockouts as far as they are drawn, in the table's place.
    expect(card.bracket?.label).toBe("Worlds 2026 bracket");
    expect(card.bracket?.rounds[0]).toMatchObject({ label: "Quarterfinals" });
    expect(card.bracket?.rounds[0].ties).toHaveLength(4);
    expect([card.featured!, ...card.following!].map(line)).toEqual([
      "KT v TES result",
      "AL v T1 upcoming",
      "HLE v CFO upcoming",
      "G2 v GEN upcoming",
    ]);
  });

  for (const [day, label] of [
    ["2026-11-20", undefined],
    ["2026-12-10", "Latest event"],
    ["2027-01-05", "Latest event"],
  ] as const) {
    it(`after the final (${day}): the event with its champion and score, then its bracket`, async () => {
      const card = await lolCardOn(`${day}T12:00:00Z`);

      expect(card.context).toBe("Worlds 2026 · Finals");
      // The event leads, as a padel tournament does; the knockouts are a week old.
      expect(card.featured).toBeUndefined();
      expect(card.following).toBeUndefined();
      expect(card.event).toEqual({
        name: "Worlds 2026",
        detail: "Finals · BO5 · Nov 14, 2026",
        status: "completed",
        // "Just finished" for two weeks, then no longer true.
        label,
        winner: "T1",
        // The team itself, for its crest beside the name.
        winnerFace: expect.objectContaining({ code: "T1" }),
        runnerUp: "GEN",
        score: "3–2",
      });
      // The knockouts in the table's place, a column a round, down to the final.
      // No champions' list beside it; only what comes next, once Lolesports lists it.
      expect(card.tables.filter((t) => t.id !== "coming-up")).toEqual([]);
      expect(card.bracket?.label).toBe("Worlds 2026 bracket");
      expect(card.bracket?.rounds.map((r) => `${r.label} ${r.ties.length}`)).toEqual([
        "Quarterfinals 4",
        "Semifinals 2",
        "Finals 1",
      ]);
      expect(card.bracket?.rounds.at(-1)?.ties[0]).toMatchObject({
        home: { code: "T1", score: 3, winner: true },
        away: { code: "GEN", score: 2, winner: false },
        decided: true,
      });
    });
  }

  it("offers the events in today's feed, following what's on until one is chosen", async () => {
    const card = await lolCardOn("2026-10-23T23:00:00Z");

    expect(card.competitions?.value).toBeNull();
    expect(card.competitions?.automatic).toBe("Follow what's on");
    // The feed's order: the event on, then the splits by how recently they ended.
    expect(card.competitions?.options).toEqual([
      { id: "worlds", label: "Worlds 2026" },
      { id: "lcs", label: "LCS Split 3" },
      { id: "lec", label: "LEC Split 3" },
      { id: "lpl", label: "LPL Split 3" },
      { id: "lck", label: "LCK Split 3" },
    ]);
  });

  it("shows the split it is set to, during Worlds too", async () => {
    const card = await lolCardOn("2026-10-23T23:00:00Z", "lck");

    expect(card.competitions?.value).toBe("lck");
    expect(card.context).toBe("LCK Split 3 · Finals");
    expect(card.tables.map((t) => t.label)).toEqual(["Standings"]);
  });

  it("follows what's on when the event it was set to is not in today's feed", async () => {
    // MSI is over: out of season the feed lists no international event but Worlds.
    const card = await lolCardOn("2026-10-23T23:00:00Z", "msi");

    expect(card.context).toBe("Worlds 2026 · Swiss");
    expect(card.competitions?.value).toBeNull();
    expect(card.competitions?.options.map((o) => o.id)).not.toContain("msi");
    // Still stored, and back when MSI is: the picker ticks it so it can be cleared.
    expect(card.competitions?.waiting).toEqual({ id: "msi", label: "MSI" });
  });

  it("has nothing waiting when the stored split is on, or none is stored", async () => {
    expect((await lolCardOn("2026-10-23T23:00:00Z", "lck")).competitions?.waiting).toBeUndefined();
    expect((await lolCardOn("2026-10-23T23:00:00Z")).competitions?.waiting).toBeUndefined();
  });

  it("once LCK's new season starts: its next match, its results and its table", async () => {
    const card = await lolCardOn("2027-01-14T12:00:00Z");

    expect(card.context).toBe("LCK Split 1 · Week 1");
    // Yesterday's and today's results, then tomorrow's game.
    expect([card.featured!, ...card.following!].map(line)).toEqual([
      "DK v KT result",
      "T1 v GEN result",
      "HLE v BFX upcoming",
    ]);
    expect(table(card)).toEqual([{ label: "Standings", rows: ["DK 1–0", "KT 0–1"] }]);
  });
});

describe("the LoL card after MSI or First Stand", () => {
  const base = { sportId: "lol", label: "League of Legends", emoji: "🎮" } as const;
  const team = (code: string): Team => ({ id: code.toLowerCase(), name: code, shortName: code, code });
  function finished(
    region: LolRegion,
    name: string,
    [winner, loser]: [string, string],
    date: string
  ): LolSplit {
    const final: BracketMatch = {
      id: `${region}-final`,
      homeTeamId: winner.toLowerCase(),
      awayTeamId: loser.toLowerCase(),
      homeScore: 3,
      awayScore: 1,
      winnerTeamId: winner.toLowerCase(),
      date,
      bestOf: 5,
    };
    return {
      region,
      name,
      season: "2027",
      ...(region === "msi" || region === "first-stand" ? { international: true } : {}),
      teams: [team(winner), team(loser)],
      standings: [],
      matches: [],
      playoffs: [{ id: "final", label: "Finals", matches: [final] }],
      champion: { teamId: final.winnerTeamId!, final },
    };
  }

  it("lists each league's next tournament under the bracket once the feed has them", () => {
    const card = __testing.lolCard(base, {
      splits: [finished("msi", "MSI 2027", ["T1", "GEN"], "2027-07-12T19:00:00Z")],
      upcoming: [
        { region: "lck", name: "LCK Cup", startDate: "2027-01-14" },
        { region: "first-stand", name: "First Stand 2027", startDate: "2027-03-10" },
      ],
    });

    expect(card.tables.map((t) => t.label)).toEqual(["Coming up"]);
    expect(card.bracket?.rounds.map((r) => r.label)).toEqual(["Finals"]);
    expect(card.tables[0].rows.map((r) => `${r.name} ${r.value}`)).toEqual([
      "LCK Cup Jan 14, 2027",
      "First Stand 2027 Mar 10, 2027",
    ]);
  });

  it.each([
    ["first-stand", "First Stand 2027"],
    ["msi", "MSI 2027"],
  ] as const)("with no bracket to draw after %s, the split winners are the latest champions, not the season's", (region, name) => {
    const card = __testing.lolCard(base, {
      splits: [
        { ...finished(region, name, ["GEN", "BLG"], "2027-03-22T12:00:00Z"), playoffs: undefined },
        finished("lck", "LCK Split 1", ["HLE", "T1"], "2027-03-01T08:00:00Z"),
        finished("lec", "LEC Split 1", ["G2", "FNC"], "2027-03-08T16:00:00Z"),
      ],
    });

    expect(card.context).toBe(name);
    expect(card.bracket).toBeUndefined();
    expect(card.tables.map((t) => ({ label: t.label, rows: t.rows.map((r) => `${r.code} ${r.value}`) }))).toEqual([
      { label: "Latest champions", rows: [`GEN ${region === "msi" ? "MSI" : "First Stand"}`, "HLE LCK", "G2 LEC"] },
    ]);
  });
});

describe("the LoL card for a league whose split is over", () => {
  const base = { sportId: "lol", label: "League of Legends", emoji: "🎮" } as const;
  const december = { timeZone: "UTC", now: Date.parse("2026-12-18T12:00:00Z") };
  const team = (code: string): Team => ({ id: code.toLowerCase(), name: code, shortName: code, code });
  const game = (id: string, home: string, away: string, status: LolMatch["status"], date: string): LolMatch => ({
    id,
    homeTeamId: home.toLowerCase(),
    awayTeamId: away.toLowerCase(),
    homeScore: status === "ft" ? 3 : null,
    awayScore: status === "ft" ? 1 : null,
    bestOf: 5,
    date,
    status,
    stageLabel: "Finals",
  });
  /** A league's split with its final played on `date` and `winner` its champion. */
  function won(region: LolRegion, name: string, [winner, loser]: [string, string], date: string): LolSplit {
    const final: BracketMatch = {
      id: `${region}-final`,
      homeTeamId: winner.toLowerCase(),
      awayTeamId: loser.toLowerCase(),
      homeScore: 3,
      awayScore: 1,
      winnerTeamId: winner.toLowerCase(),
      date,
      bestOf: 5,
    };
    return {
      region,
      name,
      season: "2026",
      teams: [team(winner), team(loser)],
      standings: [
        { position: 1, teamId: winner.toLowerCase(), wins: 14, losses: 4 },
        { position: 2, teamId: loser.toLowerCase(), wins: 12, losses: 6 },
      ],
      matches: [game(`${region}-final`, winner, loser, "ft", date)],
      playoffs: [{ id: "final", label: "Finals", matches: [final] }],
      champion: { teamId: winner.toLowerCase(), final },
    };
  }
  const lck = won("lck", "LCK Split 3", ["GEN", "HLE"], "2026-09-28T08:00:00Z");
  const lec = won("lec", "LEC Split 3", ["G2", "FNC"], "2026-09-27T15:00:00Z");
  const upcoming: LolData["upcoming"] = [
    { region: "lec", name: "LEC Versus", startDate: "2027-01-10" },
    { region: "lck", name: "LCK Cup", startDate: "2027-01-14" },
    { region: "first-stand", name: "First Stand 2027", startDate: "2027-03-10" },
  ];
  const rows = (card: DashboardSportCard, id: string): string[] | undefined =>
    card.tables.find((t) => t.id === id)?.rows.map((r) => `${r.name} ${r.value}`);

  it("leads with the split and its champion, not with September's results", () => {
    const card = __testing.lolCard(base, { splits: [lck, lec], upcoming }, "lck", december);

    expect(card.competitions?.value).toBe("lck");
    expect(card.featured).toBeUndefined();
    expect(card.following).toBeUndefined();
    expect(card.matches).toEqual([]);
    expect(card.event).toEqual({
      name: "LCK Split 3",
      detail: "Finals · BO5 · Sep 28, 2026",
      status: "completed",
      label: "Latest event",
      winner: "GEN",
      winnerFace: expect.objectContaining({ code: "GEN" }),
      runnerUp: "HLE",
      score: "3–1",
    });
  });

  it("keeps the league's final table under what comes next, its own tournament first", () => {
    const card = __testing.lolCard(base, { splits: [lck, lec], upcoming }, "lck", december);

    expect(card.tables.map((t) => t.label)).toEqual(["Coming up", "Standings"]);
    // LEC's starts sooner, but this is LCK's card.
    expect(rows(card, "coming-up")).toEqual([
      "LCK Cup Jan 14, 2027",
      "LEC Versus Jan 10, 2027",
      "First Stand 2027 Mar 10, 2027",
    ]);
    expect(rows(card, "standings")).toEqual(["GEN 14–4", "HLE 12–6"]);
    // No list of the season's champions in the table's place.
    expect(card.tables.map((t) => t.id)).not.toContain("champions");
  });

  it("keeps the table alone while Lolesports lists nothing to come", () => {
    const card = __testing.lolCard(base, { splits: [lck] }, "lck", december);

    expect(card.event?.winner).toBe("GEN");
    expect(card.tables.map((t) => t.label)).toEqual(["Standings"]);
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Split 3" }]);
  });

  it("offers a finished league by the tournament to wait for and the day it starts", () => {
    const stillOn: LolSplit = {
      ...lec,
      champion: undefined,
      matches: [...lec.matches, game("lec-next", "G2", "FNC", "scheduled", "2026-12-19T17:00:00Z")],
    };
    const card = __testing.lolCard(base, { splits: [lck, stillOn], upcoming }, null, december);

    expect(card.competitions?.options).toEqual([
      { id: "lck", label: "LCK Cup · from Jan 14" },
      // Still being played: its own name, whatever is announced after it.
      { id: "lec", label: "LEC Split 3" },
    ]);
  });

  it("keeps an international event's own name in the picker, champion and all", () => {
    const worlds: LolSplit = { ...won("worlds", "Worlds 2026", ["T1", "GEN"], "2026-11-14T08:00:00Z"), international: true };
    const card = __testing.lolCard(
      base,
      { splits: [worlds, lck], upcoming: [...upcoming, { region: "worlds", name: "Worlds 2027", startDate: "2027-10-20" }] },
      null,
      december
    );

    expect(card.event?.name).toBe("Worlds 2026");
    expect(card.competitions?.options.map((o) => o.label)).toEqual(["Worlds 2026", "LCK Cup · from Jan 14"]);
    // And its "Coming up" stays by date: next year's Worlds is not moved to the top.
    expect(rows(card, "coming-up")).toEqual([
      "LEC Versus Jan 10, 2027",
      "LCK Cup Jan 14, 2027",
      "First Stand 2027 Mar 10, 2027",
      "Worlds 2027 Oct 20, 2027",
    ]);
  });

  it("leaves a split with games still to play as it was: its games, its table, its name", () => {
    const playing: LolSplit = {
      ...lck,
      champion: undefined,
      matches: [
        game("semi", "GEN", "HLE", "ft", "2026-12-17T08:00:00Z"),
        game("final", "GEN", "HLE", "scheduled", "2026-12-19T08:00:00Z"),
      ],
    };
    const card = __testing.lolCard(base, { splits: [playing], upcoming }, "lck", december);

    expect(card.event).toBeUndefined();
    expect(card.featured).toMatchObject({ status: "result" });
    expect(card.following?.map((m) => m.status)).toEqual(["upcoming"]);
    expect(card.context).toBe("LCK Split 3 · Finals");
    expect(card.tables.map((t) => t.label)).toEqual(["Standings"]);
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Split 3" }]);
  });

  it("does not call a split over on its champion alone while a game is unplayed or live", () => {
    for (const status of ["scheduled", "live"] as const) {
      const split: LolSplit = {
        ...lck,
        matches: [...lck.matches, game("extra", "GEN", "HLE", status, "2026-12-18T12:30:00Z")],
      };
      const card = __testing.lolCard(base, { splits: [split], upcoming }, "lck", december);

      expect(card.event, status).toBeUndefined();
      expect(card.featured, status).toBeDefined();
      expect(card.competitions?.options, status).toEqual([{ id: "lck", label: "LCK Split 3" }]);
    }
  });

  it("is over all the same with a game that was postponed or cancelled and never played", () => {
    const split: LolSplit = {
      ...lck,
      matches: [
        ...lck.matches,
        game("off", "GEN", "HLE", "postponed", "2026-09-20T08:00:00Z"),
        game("gone", "GEN", "HLE", "cancelled", "2026-09-21T08:00:00Z"),
      ],
    };
    const card = __testing.lolCard(base, { splits: [split], upcoming }, "lck", december);

    expect(card.event?.winner).toBe("GEN");
    expect(card.competitions?.options).toEqual([{ id: "lck", label: "LCK Cup · from Jan 14" }]);
  });
});

describe("swissRecords", () => {
  const tie = (id: string, home: string | null, away: string | null, winner: string | null = null) => ({
    id,
    homeTeamId: home,
    awayTeamId: away,
    winnerTeamId: winner,
    status: winner ? ("ft" as const) : ("scheduled" as const),
  });

  it("is empty until a match has been decided", () => {
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [[{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig"), tie("2", "t1", "los")] }]],
      exits: [],
    };
    expect(__testing.swissRecords(stage)).toEqual([]);
  });

  it("ranks every team by its record so far, best first", () => {
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [
        [{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig", "gen"), tie("2", "t1", "los", "t1")] }],
        [
          { wins: 1, losses: 0, matches: [tie("3", "gen", "t1", "t1")] },
          { wins: 0, losses: 1, matches: [tie("4", "ig", "los")] },
        ],
      ],
      exits: [],
    };
    expect(__testing.swissRecords(stage).map((r) => [r.teamId, `${r.wins}-${r.losses}`])).toEqual([
      ["t1", "2-0"],
      ["gen", "1-1"],
      ["ig", "0-1"],
      ["los", "0-1"],
    ]);
  });

  it("does not count a series still being played, even with a leader", () => {
    const live = { ...tie("3", "gen", "t1", "t1"), status: "live" as const };
    const stage = {
      winsToAdvance: 3,
      lossesToExit: 3,
      rounds: [
        [{ wins: 0, losses: 0, matches: [tie("1", "gen", "ig", "gen"), tie("2", "t1", "los", "t1")] }],
        [{ wins: 1, losses: 0, matches: [live] }],
      ],
      exits: [],
    };
    expect(__testing.swissRecords(stage).map((r) => [r.teamId, `${r.wins}-${r.losses}`])).toEqual([
      ["gen", "1-0"],
      ["t1", "1-0"],
      ["ig", "0-1"],
      ["los", "0-1"],
    ]);
  });
});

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
    const card = __testing.footballCard(base, { ...league, knockout });
    expect(card.bracket).toBeUndefined();
    // The table stands as it did in the league phase.
    expect(card.tables).toEqual(__testing.footballCard(base, { ...league, knockout: [] }).tables);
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
    const bracket = __testing.footballCard(base, { ...league, knockout }).bracket!;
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
      __testing.footballCard(base, { ...league, knockout: rounds(legs) }).bracket!.rounds.at(-1)!.ties[0];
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
    expect(__testing.footballCard(base, { ...league, knockout: [wildCard, roundOne, ...rest] }).bracket).toBeUndefined();

    // Round One played, the conference semi-finals on, one of them against ESPN's stand-in club.
    const standIn = { ...a, id: "tbd-away", name: "TBD Away", shortName: "TBD Away", code: "TBD" };
    const semis: BracketRound = {
      ...rest[0],
      matches: [{ id: "q0", homeTeamId: a.id, awayTeamId: "tbd-away" }, drawn("q1"), drawn("q2"), drawn("q3")],
    };
    const played = (r: BracketRound): BracketRound => ({ ...r, matches: r.matches.map((m) => ({ ...m, winnerTeamId: a.id })) });
    const late = __testing.footballCard(base, {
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
    const bracket = __testing.footballCard(base, { ...league, knockout: worldCup }).bracket!;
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
    const early = __testing.footballCard(base, { ...league, knockout: four }).bracket!;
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
    const semis = __testing.footballCard(base, { ...league, knockout }).bracket!.rounds[1];
    expect(semis.ties.map((t) => t.id)).toEqual(["l0", "l3"]);
  });

  it("skips a round too big for a card, and draws nothing with nobody drawn", () => {
    const sixteen: BracketRound = { id: "round-of-32", label: "Round of 32", matches: Array.from({ length: 16 }, (_, i) => drawn(`t${i}`)) };
    const later: BracketRound[] = [
      { id: "round-of-16", label: "Round of 16", matches: Array.from({ length: 8 }, (_, i) => open(`r${i}`)) },
      { id: "quarter-final", label: "Quarter-finals", matches: [open("q0"), open("q1"), open("q2"), open("q3")] },
    ];
    // The round of 32 is being played; the columns that fit have nobody in them yet.
    expect(__testing.footballCard(base, { ...league, knockout: [sixteen, ...later] }).bracket).toBeUndefined();
    expect(__testing.footballCard(base, { ...league, knockout: [] }).bracket).toBeUndefined();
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
    const card = __testing.footballCard(base, { ...league, matches, knockout: final(a.id) }, july);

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
    const card = __testing.footballCard(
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
    const card = __testing.footballCard(
      base,
      { ...league, matches: [...matches, played("next", status, "2026-07-21T19:00:00Z")], knockout: final(a.id) },
      july
    );

    expect(card.event).toBeUndefined();
    expect(card.featured).toBeDefined();
    expect([card.featured!, ...card.following!].map((m) => m.status)).toContain(status === "live" ? "live" : "upcoming");
  });

  it("keeps its latest results when everything is played and the final names no winner", () => {
    const undecided = __testing.footballCard(base, { ...league, matches, knockout: final() }, july);
    expect(undecided.event).toBeUndefined();
    expect(undecided.featured).toMatchObject({ status: "result" });

    // A league, which has no knockout at all.
    const noCup = __testing.footballCard(base, { ...league, matches, knockout: [] }, july);
    expect(noCup.event).toBeUndefined();
    expect(noCup.featured).toMatchObject({ status: "result" });
  });
});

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
    const lead = __testing.leadOrChampion([], series, teams, clock);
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
    const lead = __testing.leadOrChampion([], postseason, teams, clock);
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
    const lead = __testing.leadOrChampion([game], eight, teams, clock);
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
    const lead = __testing.leadOrChampion([game], first, teams, clock);
    expect(lead.bracket).toBeUndefined();
    expect(lead.featured).toBeDefined();
  });

  it("says Just finished for two weeks after the final", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-11-01T12:00:00Z") };
    expect(__testing.leadOrChampion([], series, teams, clock).event?.label).toBeUndefined();
  });

  it("keeps the games while there are any, and names nobody before the final is won", () => {
    const clock = { timeZone: "UTC", now: Date.parse("2026-10-29T12:00:00Z") };
    const withGames = __testing.leadOrChampion([game], series, teams, clock);
    expect(withGames.featured).toBeDefined();
    expect(withGames.event).toBeUndefined();
    const open = [{ ...series[0], matches: [{ ...series[0].matches[0], winnerTeamId: null }] }];
    expect(__testing.leadOrChampion([], open, teams, clock).event).toBeUndefined();
    expect(__testing.leadOrChampion([], undefined, teams, clock).event).toBeUndefined();
  });
});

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
    expect(__testing.racquetCard(base, week, "ATP").event).toMatchObject({ name: "Vienna", status: "live" });
    const off = tour([tournament("Paris Masters", "upcoming")]);
    expect(__testing.racquetCard(base, off, "ATP").event).toMatchObject({ name: "Paris Masters", status: "upcoming" });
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
    expect(__testing.racquetCard(base, gap, "ATP", december).event).toMatchObject({
      name: "Next Gen Finals",
      status: "upcoming",
      href: "/portal/entertainment/sports/tennis/next-gen",
    });
    // Nothing left on the calendar: the last event, as the feed scored it.
    const over = { ...gap, calendar: gap.calendar!.slice(0, 1) };
    expect(__testing.racquetCard(base, over, "ATP", december).event).toMatchObject({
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
    expect(__testing.racquetCard(base, week, "ATP", monday).event).toMatchObject({
      name: "Paris Masters",
      status: "completed",
      winner: "C. Alcaraz",
      runnerUp: "J. Sinner",
    });

    const tuesday = { timeZone: "America/Costa_Rica", now: Date.parse("2026-11-10T15:00:00Z") };
    const next = __testing.racquetCard(base, week, "ATP", tuesday).event;
    expect(next).toMatchObject({ name: "Stockholm", status: "live" });
    expect(next?.winner).toBeUndefined();
  });

  it("does not lead with a finished tournament nobody is named the champion of", () => {
    const paris = { ...tournament("Paris Masters", "completed"), endDate: "2026-11-08" };
    const week = tour([paris, tournament("Stockholm", "upcoming")]);
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    expect(__testing.racquetCard(base, week, "ATP", monday).event).toMatchObject({ name: "Stockholm" });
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
      const event = __testing.racquetCard(base, week, "ATP", sunday).event!;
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
      const profiles = __testing.racquetCard(base, week, "ATP", sunday).event!.profiles!;
      expect(profiles.fritz.ranking).toBe("#4 · 4,635 pts");
      expect(profiles.rune.ranking).toBeUndefined();

      const pair = { id: "fritz", name: "T. Fritz / C. Ruud", shortName: "Fritz / Ruud", code: "1" };
      const padel = { ...base, sportId: "padel", label: "Padel" } as const;
      const pairs = {
        ...tour([{ ...won, bracket: rounds("fritz") }]),
        drawPlayers: [pair, ...players.slice(1)],
        rankings: [ranked(1, "T. Fritz"), ranked(2, "C. Ruud")],
      };
      expect(__testing.racquetCard(padel, pairs, "Premier Padel", sunday).event!.profiles!.fritz.ranking).toBe("#1 / #2");
    });

    it("names no winner while the final is unplayed", () => {
      const week = { ...tour([{ ...tournament("Stockholm", "live"), bracket: rounds() }]), drawPlayers: players };
      const event = __testing.racquetCard(base, week, "ATP", sunday).event!;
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
      const bracket = __testing.racquetCard(base, week, "ATP", sunday).bracket!;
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
      const tie = __testing.racquetCard(base, week, "ATP", sunday).bracket!.rounds.at(-1)!.ties[0];
      expect([tie.home.score, tie.away.score]).toEqual([1, 0]);
    });

    it("draws no bracket while the event is before its last eight, even with a quarter-final drawn", () => {
      const sixteen = Array.from({ length: 16 }, (_, i) => ({ id: `r${i}`, homeTeamId: "fritz", awayTeamId: "paul" }));
      const early: BracketRound[] = [
        { id: "round-of-32", label: "Round of 32", matches: sixteen },
        { id: "quarter-final", label: "Quarter-finals", matches: [{ id: "q0", homeTeamId: "fritz", awayTeamId: "ruud" }] },
      ];
      const week = { ...tour([{ ...tournament("Stockholm", "live"), bracket: early }]), drawPlayers: players };
      expect(__testing.racquetCard(base, week, "ATP", sunday).bracket).toBeUndefined();
    });

    it("draws no bracket for an event still to start", () => {
      const next = { ...tournament("Stockholm", "upcoming"), bracket: rounds() };
      const week = { ...tour([next]), drawPlayers: players };
      expect(__testing.racquetCard(base, week, "ATP", sunday).bracket).toBeUndefined();
    });

    it("reads a draw the feed did not ship, and goes without when there is none", () => {
      const week = tour([won]);
      expect(__testing.racquetCard(base, week, "ATP", sunday).event?.seeds).toBeUndefined();
      const draw = { tournamentId: "Stockholm", rounds: rounds("fritz"), players };
      const event = __testing.racquetCard(base, week, "ATP", sunday, draw).event!;
      expect(event.seeds?.map((p) => p.id)).toEqual(["fritz", "ruud", "rune"]);
      expect(event.winnerFace?.id).toBe("fritz");
    });
  });

  it("links the tournament to its own page, not the sport's", () => {
    const week = tour([tournament("vienna-2026", "live")]);
    expect(__testing.racquetCard(base, week, "ATP").event?.href).toBe("/portal/entertainment/sports/tennis/vienna-2026");
    const padel = { ...base, sportId: "padel", label: "Padel" } as const;
    expect(__testing.racquetCard(padel, week, "Premier Padel").event?.href).toBe(
      "/portal/entertainment/sports/padel/vienna-2026"
    );
  });
});

describe("surfCard", () => {
  const stop = (id: string, status: SurfEvent["status"], startDate: string): SurfEvent => ({
    id,
    slug: id,
    name: id,
    location: "Supertubos, Peniche, Portugal",
    startDate,
    endDate: startDate,
    status,
    stop: 1,
  });
  const base = { sportId: "surf", label: "Surfing", emoji: "🏄" } as const;
  const data = (events: SurfEvent[]): SurfData => ({
    season: 2026,
    events,
    rankings: [{ position: 1, athleteId: "3994", name: "Yago Dora", country: "Brazil", points: 48865 }],
  });

  it("leads with the stop on now, else the next, beside the tour's rankings", () => {
    const on = __testing.surfCard(base, data([stop("Pipe", "upcoming", "2026-12-08"), stop("Portugal", "live", "2026-10-16")]));
    expect(on.event).toMatchObject({ name: "Portugal", status: "live" });
    expect(on.tables[0]).toMatchObject({ label: "Rankings", rows: [{ position: 1, name: "Yago Dora", value: "48,865" }] });

    const off = __testing.surfCard(base, data([stop("Pipe", "upcoming", "2026-12-08"), stop("Philippines", "upcoming", "2026-10-31")]));
    expect(off.event).toMatchObject({ name: "Philippines", status: "upcoming" });
  });

  it("draws the stop's head-to-head heats and puts a face to its winner", () => {
    const surfer = (athleteId: string, name: string, score: number, place: number) => ({ athleteId, name, score, place, imageUrl: `${athleteId}.png` });
    const heat = (id: string, surfers: ReturnType<typeof surfer>[]) => ({ id, number: 1, status: "completed" as const, surfers });
    const won = { ...stop("Philippines", "completed", "2026-11-08"), winner: "Yago Dora", runnerUp: "Ítalo Ferreira" };
    const draw = {
      eventId: "Philippines",
      rounds: [
        // Three in the water: not a tie of two.
        { label: "Round 1", heats: [heat("r1", [surfer("1", "Yago Dora", 14, 1), surfer("2", "Ítalo Ferreira", 12, 2), surfer("3", "Jack Robinson", 9, 3)])] },
        { label: "Semifinals", heats: [heat("s1", [surfer("1", "Yago Dora", 15.5, 1), surfer("3", "Jack Robinson", 11, 2)])] },
        { label: "Final", heats: [heat("f", [surfer("2", "Ítalo Ferreira", 13.17, 2), surfer("1", "Yago Dora", 16.9, 1)])] },
      ],
    };
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    const card = __testing.surfCard(base, { ...data([won]), draw }, monday);
    expect(card.bracket).toMatchObject({ label: "Philippines heats", short: "Heats" });
    expect(card.bracket?.rounds.map((r) => r.label)).toEqual(["Semifinals", "Final"]);
    expect(card.bracket?.rounds[1].ties[0]).toMatchObject({
      home: { code: "Ferreira", score: 13.17, winner: false },
      away: { code: "Dora", score: 16.9, winner: true },
      decided: true,
    });
    expect(card.event?.winnerFace).toMatchObject({ shortName: "Yago Dora", logoUrl: "1.png" });

    // Another stop's draw says nothing of this one.
    const other = __testing.surfCard(base, { ...data([won]), draw: { ...draw, eventId: "Pipe" } }, monday);
    expect(other.bracket).toBeUndefined();
    expect(other.event?.winnerFace).toBeUndefined();
  });

  it("names the world champion and calls the rankings final once every stop of the season is surfed", () => {
    const christmas = { timeZone: "UTC", now: Date.parse("2026-12-25T12:00:00Z") };
    const season = [stop("Portugal", "completed", "2026-10-16"), stop("Pipe", "completed", "2026-12-08")];
    const over = __testing.surfCard(base, data(season), christmas);
    expect(over.context).toBe("2026 champion · Yago Dora");
    expect(over.tables[0]).toMatchObject({ id: "wsl", label: "2026 final rankings", rows: [{ name: "Yago Dora" }] });

    // Next season's first stop, already listed, does not reopen this one.
    const listed = __testing.surfCard(base, data([...season, stop("Snapper", "upcoming", "2027-02-01")]), christmas);
    expect(listed.context).toBe("2026 champion · Yago Dora");
    expect(listed.tables[0].label).toBe("2026 final rankings");
  });

  it("names no champion while a stop of the season is still to come or in the water", () => {
    for (const status of ["upcoming", "live"] as const) {
      const card = __testing.surfCard(base, data([stop("Portugal", "completed", "2026-10-16"), stop("Pipe", status, "2026-12-08")]));
      expect(card.context, status).toBe("Championship Tour");
      expect(card.tables[0].label, status).toBe("Rankings");
    }
  });

  it("names no champion from a feed with none of the season's stops, or with no rankings", () => {
    const empty = __testing.surfCard(base, data([]));
    expect(empty.context).toBe("Championship Tour");
    expect(empty.tables[0].label).toBe("Rankings");

    // Only last season's stops: all completed, none of them 2026's.
    const stale = __testing.surfCard(base, data([stop("Pipe", "completed", "2025-12-08")]));
    expect(stale.context).toBe("Championship Tour");
    expect(stale.tables[0].label).toBe("Rankings");

    const unranked = __testing.surfCard(base, { ...data([stop("Pipe", "completed", "2026-12-08")]), rankings: [] });
    expect(unranked.context).toBe("Championship Tour");
  });

  it("keeps the stop won yesterday, with its winner", () => {
    const won = { ...stop("Philippines", "completed", "2026-11-08"), winner: "Yago Dora", runnerUp: "Ítalo Ferreira" };
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    expect(__testing.surfCard(base, data([won, stop("Pipe", "upcoming", "2026-12-08")]), monday).event).toMatchObject({
      name: "Philippines",
      status: "completed",
      winner: "Yago Dora",
    });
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
    const lead = __testing.leadGames(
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
    expect(ids(__testing.leadGames([...ahead, ...results], clock))).toEqual(["r2", "r3", "r4", "u1", "u2"]);
    // Nothing played lately: the games to come fill the box.
    expect(ids(__testing.leadGames(ahead, clock))).toEqual(["u1", "u2", "u3", "u4"]);
  });

  it("puts what is live between the results and the games to come", () => {
    const lead = __testing.leadGames(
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
    expect(ids(__testing.leadGames(old, clock))).toEqual(["a", "b"]);
    expect(__testing.leadGames([], clock)).toEqual({ following: [] });
  });
});

