import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every feed is a double: this pins what the refresh reads and what it
// reports, and no provider is asked for anything.
vi.mock("./jolpica-f1-service", () => ({ getF1Data: vi.fn() }));
vi.mock("./balldontlie-nba-service", () => ({ getNbaData: vi.fn() }));
vi.mock("./espn-nfl-service", () => ({ getNflData: vi.fn() }));
vi.mock("./espn-mlb-service", () => ({ getMlbData: vi.fn() }));
vi.mock("./espn-nhl-service", () => ({ getNhlData: vi.fn() }));
vi.mock("./lolesports-service", () => ({ getLolData: vi.fn() }));
vi.mock("./espn-tennis-service", () => ({ getTennisData: vi.fn() }));
vi.mock("./padel-api-service", () => ({ getPadelData: vi.fn() }));
vi.mock("./wsl-surf-service", () => ({ getSurfData: vi.fn() }));
vi.mock("./football-service", () => ({ getFootballCompetition: vi.fn() }));

import { F1_DATA } from "@/lib/data/sports/f1";
import { getFootballLeague } from "@/lib/data/sports/football";
import { NBA_DATA } from "@/lib/data/sports/nba";
import { SURF_DATA } from "@/lib/data/sports/surf";

import { getNbaData } from "./balldontlie-nba-service";
import { ESPN_FOOTBALL_LEAGUES } from "./espn-football-service";
import { getMlbData } from "./espn-mlb-service";
import { getNflData } from "./espn-nfl-service";
import { getNhlData } from "./espn-nhl-service";
import { getTennisData } from "./espn-tennis-service";
import { getFootballCompetition } from "./football-service";
import { getF1Data } from "./jolpica-f1-service";
import { getLolData } from "./lolesports-service";
import { getPadelData } from "./padel-api-service";
import { refreshSportsFeeds } from "./sports-refresh-service";
import { getSurfData } from "./wsl-surf-service";

const SINGLE_FEEDS = {
  f1: getF1Data,
  nba: getNbaData,
  nfl: getNflData,
  mlb: getMlbData,
  nhl: getNhlData,
  lol: getLolData,
  tennis: getTennisData,
  padel: getPadelData,
  surf: getSurfData,
} as const;
const feedMocks = Object.values(SINGLE_FEEDS).map((feed) => vi.mocked(feed as () => Promise<unknown>));

beforeEach(() => {
  // Each provider answering with data of its own: never the sample object.
  for (const feed of feedMocks) feed.mockResolvedValue({ live: true });
  vi.mocked(getFootballCompetition).mockImplementation(async (id) => ({ ...getFootballLeague(id) }));
});

afterEach(() => {
  vi.resetAllMocks();
});

describe("refreshSportsFeeds", () => {
  it("reads every feed once, football's default competition and each of ESPN's included", async () => {
    const result = await refreshSportsFeeds();

    for (const [name, feed] of Object.entries(SINGLE_FEEDS)) expect(feed, name).toHaveBeenCalledTimes(1);
    const competitions = vi.mocked(getFootballCompetition).mock.calls.map(([id]) => id);
    expect(competitions).toEqual(["uefa-champions-league", ...ESPN_FOOTBALL_LEAGUES.map((l) => l.id)]);
    expect(ESPN_FOOTBALL_LEAGUES.length).toBeGreaterThan(0);
    expect(result).toEqual({ read: 9 + competitions.length, sample: [] });
  });

  it("names the feeds that answered with their sample: the provider failed and nothing was cached", async () => {
    vi.mocked(getF1Data).mockResolvedValue(F1_DATA);
    vi.mocked(getNbaData).mockResolvedValue(NBA_DATA);
    vi.mocked(getSurfData).mockResolvedValue(SURF_DATA);

    const result = await refreshSportsFeeds();

    expect(result.sample).toEqual(["f1", "nba", "surf"]);
    // Still counted as read: the number says what was asked, not what answered.
    expect(result.read).toBe(10 + ESPN_FOOTBALL_LEAGUES.length);
  });

  it("names a feed that threw, and reads the rest all the same", async () => {
    const espnLeague = ESPN_FOOTBALL_LEAGUES[0].id;
    vi.mocked(getLolData).mockRejectedValue(new Error("lolesports 503"));
    vi.mocked(getFootballCompetition).mockImplementation(async (id) => {
      if (id === espnLeague) throw new Error("espn 500");
      return { ...getFootballLeague(id) };
    });

    const result = await refreshSportsFeeds();

    expect(result.sample).toEqual(["lol", `football:${espnLeague}`]);
    for (const [name, feed] of Object.entries(SINGLE_FEEDS)) expect(feed, name).toHaveBeenCalledTimes(1);
    expect(getFootballCompetition).toHaveBeenCalledTimes(1 + ESPN_FOOTBALL_LEAGUES.length);
  });

  it("does not take live data that merely equals the sample for the sample", async () => {
    vi.mocked(getNbaData).mockResolvedValue({ ...NBA_DATA });

    expect((await refreshSportsFeeds()).sample).toEqual([]);
  });

  it("reads F1 as of now, not as of an argument left over from the list", async () => {
    await refreshSportsFeeds();

    expect(getF1Data).toHaveBeenCalledWith();
  });
});
