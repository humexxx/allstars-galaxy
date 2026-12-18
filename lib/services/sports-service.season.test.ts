import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The league cards between two seasons: each feed is handed in, and ESPN's
// season calendar is the one thing asked for on top of it.
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/services/espn-mlb-service", () => ({ getMlbData: vi.fn() }));
vi.mock("@/lib/services/espn-nfl-service", () => ({ getNflData: vi.fn() }));
vi.mock("@/lib/services/espn-nhl-service", () => ({ getNhlData: vi.fn() }));
vi.mock("@/lib/services/espn-news-service", () => ({ getEspnNews: vi.fn(async () => []) }));
vi.mock("@/lib/services/espn-site", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/espn-site")>()),
  getEspnSeasonStart: vi.fn(),
}));

import { getMlbData } from "@/lib/services/espn-mlb-service";
import { getNflData } from "@/lib/services/espn-nfl-service";
import { getNhlData } from "@/lib/services/espn-nhl-service";
import { getEspnSeasonStart } from "@/lib/services/espn-site";
import type { BracketRound, Match, Team } from "@/types/sports";

import { getDashboardSportCard } from "./sports-service";

const NOW = "2026-12-18T12:00:00Z";
const OPENING_DAY = "2027-02-20T08:00Z";

const club = (id: string, shortName: string): Team => ({ id, name: shortName, shortName, code: id.toUpperCase() });
const teams = [club("mil", "Brewers"), club("tb", "Rays")];
const game = (status: Match["status"], kickoff: string): Match => ({
  id: `g-${kickoff}`,
  kickoff,
  homeTeamId: "tb",
  awayTeamId: "mil",
  homeScore: status === "ft" ? 1 : null,
  awayScore: status === "ft" ? 4 : null,
  status,
});
const worldSeries: BracketRound[] = [
  {
    id: "final",
    label: "World Series",
    matches: [
      { id: "ws", homeTeamId: "tb", awayTeamId: "mil", homeScore: 1, awayScore: 4, winnerTeamId: "mil", bestOf: 7, date: "2026-10-28T23:00:00Z" },
    ],
  },
];
const feed = (games: Match[], playoffs: BracketRound[] = []) => ({ season: 2026, teams, games, standings: [], playoffs });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("a league card with no game to lead with", () => {
  it("says when the next season starts", async () => {
    vi.mocked(getMlbData).mockResolvedValue(feed([]));
    vi.mocked(getEspnSeasonStart).mockResolvedValue(OPENING_DAY);

    const card = await getDashboardSportCard("mlb");

    expect(card?.featured).toBeUndefined();
    expect(card?.note).toEqual({ title: "Next season", when: { label: "Starts", startsAt: OPENING_DAY } });
  });

  it("says it under the champion too, once the feed has dropped the postseason's games", async () => {
    vi.mocked(getMlbData).mockResolvedValue(feed([], worldSeries));
    vi.mocked(getEspnSeasonStart).mockResolvedValue(OPENING_DAY);

    const card = await getDashboardSportCard("mlb");

    expect(card?.event).toMatchObject({ name: "World Series", winner: "Brewers" });
    expect(card?.note).toEqual({ title: "Next season", when: { label: "Starts", startsAt: OPENING_DAY } });
  });

  it.each([
    ["a start already past: the season being played, or the one just over", "2026-03-25T08:00Z"],
    ["a start at this very moment", NOW],
    ["no start from ESPN", null],
  ])("has no note for %s", async (_what, startsAt) => {
    vi.mocked(getMlbData).mockResolvedValue(feed([]));
    vi.mocked(getEspnSeasonStart).mockResolvedValue(startsAt);

    const card = await getDashboardSportCard("mlb");

    expect(card).not.toBeNull();
    expect(card?.note).toBeUndefined();
  });

  it("has a note from the first moment the start is ahead", async () => {
    vi.mocked(getMlbData).mockResolvedValue(feed([]));
    vi.mocked(getEspnSeasonStart).mockResolvedValue("2026-12-18T12:00:01Z");

    expect((await getDashboardSportCard("mlb"))?.note?.title).toBe("Next season");
  });

  it.each([
    ["a game to come", game("scheduled", "2026-12-19T23:00:00Z")],
    ["only results", game("ft", "2026-10-01T23:00:00Z")],
  ])("has no note, and asks ESPN for nothing more, while the card leads with %s", async (_what, lead) => {
    vi.mocked(getMlbData).mockResolvedValue(feed([lead]));
    vi.mocked(getEspnSeasonStart).mockResolvedValue(OPENING_DAY);

    const card = await getDashboardSportCard("mlb");

    expect(card?.featured).toBeDefined();
    expect(card?.note).toBeUndefined();
    expect(getEspnSeasonStart).not.toHaveBeenCalled();
  });

  it("asks ESPN for each league's own season", async () => {
    vi.mocked(getMlbData).mockResolvedValue(feed([]));
    vi.mocked(getNflData).mockResolvedValue(feed([]));
    vi.mocked(getNhlData).mockResolvedValue(feed([]));
    vi.mocked(getEspnSeasonStart).mockImplementation(async (_sport, league) =>
      league === "nhl" ? "2027-09-20T07:00Z" : league === "nfl" ? "2027-08-05T07:00Z" : OPENING_DAY
    );

    const [mlb, nfl, nhl] = await Promise.all([
      getDashboardSportCard("mlb"),
      getDashboardSportCard("nfl"),
      getDashboardSportCard("nhl"),
    ]);

    expect(vi.mocked(getEspnSeasonStart).mock.calls).toEqual(
      expect.arrayContaining([
        ["baseball", "mlb"],
        ["football", "nfl"],
        ["hockey", "nhl"],
      ])
    );
    expect(mlb?.note?.when?.startsAt).toBe(OPENING_DAY);
    expect(nfl?.note?.when?.startsAt).toBe("2027-08-05T07:00Z");
    expect(nhl?.note?.when?.startsAt).toBe("2027-09-20T07:00Z");
  });
});
