import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const fetchHeaderDays = vi.fn();
vi.mock("./espn-scoreboard", async (original) => ({
  ...(await original<typeof import("./espn-scoreboard")>()),
  fetchHeaderDays: (...args: unknown[]) => fetchHeaderDays(...args),
}));

import type { Match, Team } from "@/types/sports";

import { __testing, flagHighlights, getGameHighlights } from "./espn-highlights-service";

const { highlightsFrom, easternDay, eventOf } = __testing;

const page = (id: number, headline: string, originalPublishDate?: string) => ({
  id,
  headline,
  originalPublishDate,
  links: { web: { href: "https://www.espn.com/v" } },
});

describe("espn highlights", () => {
  it("keys a game by its day, whatever instant of it the caller sends", () => {
    const game = { sport: "nba", eventId: "401", kickoff: "2026-12-02T00:30:00Z" } as const;
    const later = __testing.keyed({ ...game, kickoff: "2026-12-02T03:59:59.123Z" });
    expect(__testing.keyed(game)).toEqual(later);
    expect(__testing.easternDay(later.kickoff)).toBe("2026-12-01");
  });

  it("maps a video to a clip, the stream and the MP4 both, and drops what cannot be shown", () => {
    const { recap, moments } = highlightsFrom({
      videos: [
        {
          id: 50659247,
          headline: "Pacers vs. Cavaliers: Game Highlights",
          duration: 74,
          thumbnail: "https://cdn.example/a.jpg",
          originalPublishDate: "2026-12-02T02:32:35Z",
          links: {
            web: { href: "https://www.espn.com/video/clip/_/id/50659247" },
            source: {
              href: "https://cdn.example/a.mp4",
              HD: { href: "https://cdn.example/a-hd.mp4" },
              HLS: { href: "https://cdn.example/a.m3u8", HD: { href: "https://cdn.example/a-hd.m3u8" } },
            },
          },
        },
        // Nothing to play or open, no headline, a link that is not https.
        { id: 2, headline: "No links" },
        { id: 3, links: { web: { href: "https://www.espn.com/x" } } },
        { id: 4, headline: "Plain http", links: { source: { href: "http://cdn.example/b.mp4" } } },
      ],
    });
    expect(recap).toEqual({
      id: "50659247",
      headline: "Pacers vs. Cavaliers: Game Highlights",
      seconds: 74,
      thumbnailUrl: "https://cdn.example/a.jpg",
      streamUrl: "https://cdn.example/a-hd.m3u8",
      videoUrl: "https://cdn.example/a-hd.mp4",
      pageUrl: "https://www.espn.com/video/clip/_/id/50659247",
      publishedAt: "2026-12-02T02:32:35Z",
    });
    expect(moments).toEqual([]);
    expect(highlightsFrom({})).toEqual({ recap: null, moments: [] });
  });

  it("keeps the recap apart from the plays, and the plays in the order they happened", () => {
    const { recap, moments } = highlightsFrom({
      videos: [
        page(2, "Late three", "2026-12-02T02:06:27Z"),
        page(3, "Pacers vs. Cavaliers: Game Highlights", "2026-12-02T02:32:35Z"),
        page(1, "Alley-oop slam", "2026-12-02T01:50:31Z"),
      ],
    });
    expect(recap?.id).toBe("3");
    expect(moments.map((c) => c.id)).toEqual(["1", "2"]);
  });

  it("takes the recap from the scores bar when the game's summary lists only its plays", () => {
    const { recap, moments } = highlightsFrom(
      { videos: [page(1, "Zach Whitecloud scores 36 seconds into the game")] },
      page(9, "Calgary Flames vs. Detroit Red Wings: Game Highlights")
    );
    expect(recap?.id).toBe("9");
    expect(moments.map((c) => c.id)).toEqual(["1"]);
  });

  describe("flagHighlights", () => {
    const teams = new Map<string, Team>([
      ["IND", { id: "IND", name: "Indiana Pacers", shortName: "Pacers", code: "IND" }],
      ["CLE", { id: "CLE", name: "Cleveland Cavaliers", shortName: "Cavaliers", code: "CLE" }],
      ["NYK", { id: "NYK", name: "New York Knicks", shortName: "Knicks", code: "NYK" }],
      ["CHI", { id: "CHI", name: "Chicago Bulls", shortName: "Bulls", code: "CHI" }],
    ]);
    const match = (id: string, home: string, away: string, kickoff: string, status: Match["status"] = "ft"): Match => ({
      id,
      homeTeamId: home,
      awayTeamId: away,
      homeScore: status === "ft" ? 100 : null,
      awayScore: status === "ft" ? 98 : null,
      kickoff,
      status,
    });
    const event = (id: string, date: string, names: [string, string], video = true) => ({
      id,
      date,
      competitors: names.map((displayName) => ({ displayName })),
      ...(video ? { video: { id: 1, headline: "Game Highlights" } } : {}),
    });
    const now = Date.parse("2026-12-02T12:00:00Z");

    it("marks the finished games ESPN has cut a recap for, by the day and the two clubs", async () => {
      fetchHeaderDays.mockResolvedValue([
        event("401", "2026-12-02T00:00Z", ["Indiana Pacers", "Cleveland Cavaliers"]),
        // Played, but its recap is not out yet.
        event("402", "2026-12-02T01:00Z", ["New York Knicks", "Chicago Bulls"], false),
      ]);
      const out = await flagHighlights(
        { sport: "nba" },
        [
          match("1", "CLE", "IND", "2026-12-02T00:00:00Z"),
          match("2", "CHI", "NYK", "2026-12-02T01:00:00Z"),
          match("3", "CLE", "NYK", "2026-12-03T00:00:00Z", "scheduled"),
        ],
        teams,
        now
      );
      expect(out.map((m) => m.highlightsId)).toEqual(["401", undefined, undefined]);
      expect(fetchHeaderDays).toHaveBeenCalledWith({ sport: "basketball", league: "nba" }, "2026-12-01", "2026-12-01");
    });

    it("never gives a game another game's recap, and survives an event the feed sent broken", async () => {
      const clubs = new Map<string, Team>([
        ["ESP", { id: "ESP", name: "RCD Espanyol de Barcelona", shortName: "Espanyol", code: "ESP" }],
        ["ATM", { id: "ATM", name: "Club Atlético de Madrid", shortName: "Atleti", code: "ATM" }],
      ]);
      fetchHeaderDays.mockResolvedValue([
        // Its own game, no recap yet; the Clásico of the same day has one.
        event("501", "2026-12-02T00:00Z", ["Espanyol", "Atlético Madrid"], false),
        event("502", "2026-12-02T01:00Z", ["Barcelona", "Real Madrid"]),
        event("503", "TBD", ["Barcelona", "Real Madrid"]),
      ]);
      const out = await flagHighlights(
        { sport: "football", league: "la-liga" },
        [match("1", "ESP", "ATM", "2026-12-02T00:00:00Z")],
        clubs,
        now
      );
      expect(out[0].highlightsId).toBeUndefined();
    });

    it("asks for nothing without a recent result, and leaves the games alone when ESPN fails", async () => {
      fetchHeaderDays.mockReset();
      const old = [match("1", "CLE", "IND", "2026-10-25T00:00:00Z"), match("2", "CHI", "NYK", "2026-12-03T00:00:00Z", "scheduled")];
      expect(await flagHighlights({ sport: "nba" }, old, teams, now)).toBe(old);
      expect(fetchHeaderDays).not.toHaveBeenCalled();

      fetchHeaderDays.mockRejectedValue(new Error("502"));
      const recent = [match("1", "CLE", "IND", "2026-12-02T00:00:00Z")];
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await flagHighlights({ sport: "nba" }, recent, teams, now)).toBe(recent);
      warn.mockRestore();
    });
  });

  describe("getGameHighlights", () => {
    const game = { sport: "nba", eventId: "999", kickoff: "2026-12-02T00:30:00Z" } as const;
    const restore = (): void => {
      __testing.failedAt.clear();
      vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests"))));
    };

    it("leaves a game that just failed alone for a minute, then asks again", async () => {
      __testing.failedAt.clear();
      const spy = vi.fn(async () => new Response("", { status: 404 }));
      vi.stubGlobal("fetch", spy);
      const now = Date.parse("2026-12-02T12:00:00Z");

      await expect(getGameHighlights(game, now)).rejects.toThrow("espn summary 404");
      const asked = spy.mock.calls.length;
      expect(asked).toBeGreaterThan(0);

      await expect(getGameHighlights(game, now + 30_000)).rejects.toThrow("failed a moment ago");
      expect(spy).toHaveBeenCalledTimes(asked);
      // Another game is not held back by this one's failure.
      await expect(getGameHighlights({ ...game, eventId: "1000" }, now + 30_000)).rejects.toThrow("espn summary 404");

      const before = spy.mock.calls.length;
      await expect(getGameHighlights(game, now + 61_000)).rejects.toThrow("espn summary 404");
      expect(spy.mock.calls.length).toBeGreaterThan(before);
      restore();
    });

    it("forgets the failure once the game reads", async () => {
      __testing.failedAt.clear();
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ videos: [] }), { status: 200 })));

      await expect(getGameHighlights(game)).resolves.toEqual({ recap: null, moments: [] });
      expect(__testing.failedAt.size).toBe(0);
      restore();
    });
  });

  it("files a late game under the US Eastern day it was played", () => {
    // 10 pm in Los Angeles on the 1st is already the 2nd in UTC.
    expect(easternDay("2026-12-02T06:00:00Z")).toBe("2026-12-02");
    expect(easternDay("2026-12-02T03:00:00Z")).toBe("2026-12-01");
  });

  it("finds the game on the day's scoreboard by its two clubs, whoever is home and however each feed spells them", () => {
    const nba = [
      { id: "1", names: ["Indiana Pacers", "Cleveland Cavaliers"] },
      { id: "2", names: ["Portland Trail Blazers", "LA Clippers"] },
    ];
    expect(eventOf(nba, { home: "Cleveland Cavaliers", away: "Indiana Pacers" })).toBe("1");
    expect(eventOf(nba, { home: "Clippers", away: "Trail Blazers" })).toBe("2");
    expect(eventOf(nba, { home: "Boston Celtics", away: "Indiana Pacers" })).toBeUndefined();

    // football-data's names against ESPN's, three Madrid-or-Real clubs on one day.
    const laLiga = [
      { id: "10", names: ["Real Sociedad", "Real Madrid"] },
      { id: "11", names: ["Barcelona", "Atlético Madrid"] },
      { id: "12", names: ["Real Betis", "Rayo Vallecano"] },
    ];
    expect(eventOf(laLiga, { home: "Real Sociedad de Fútbol", away: "Real Madrid CF" })).toBe("10");
    expect(eventOf(laLiga, { home: "FC Barcelona", away: "Club Atlético de Madrid" })).toBe("11");
    expect(eventOf(laLiga, { home: "Real Betis Balompié", away: "Rayo Vallecano de Madrid" })).toBe("12");
    expect(eventOf(laLiga, { home: "Sevilla FC", away: "Real Madrid CF" })).toBeUndefined();
  });
});
