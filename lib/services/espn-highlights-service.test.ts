import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { __testing } from "./espn-highlights-service";

const { clipsFrom, easternDay, eventOf } = __testing;

describe("espn highlights", () => {
  it("maps a summary's videos to clips, the stream and the MP4 both, and drops what cannot be shown", () => {
    const clips = clipsFrom({
      videos: [
        {
          id: 50659247,
          headline: "Pacers vs. Cavaliers: Game Highlights",
          duration: 74,
          thumbnail: "https://cdn.example/a.jpg",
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
    expect(clips).toEqual([
      {
        id: "50659247",
        headline: "Pacers vs. Cavaliers: Game Highlights",
        seconds: 74,
        thumbnailUrl: "https://cdn.example/a.jpg",
        streamUrl: "https://cdn.example/a-hd.m3u8",
        videoUrl: "https://cdn.example/a-hd.mp4",
        pageUrl: "https://www.espn.com/video/clip/_/id/50659247",
      },
    ]);
    expect(clipsFrom({})).toEqual([]);
    const page = (id: number, headline: string) => ({ id, headline, links: { web: { href: "https://www.espn.com/v" } } });
    const order = clipsFrom({ videos: [page(1, "Big dunk"), page(2, "Late three"), page(3, "Pacers vs. Cavaliers: Game Highlights")] });
    // The recap leads; the plays keep ESPN's order.
    expect(order.map((c) => c.id)).toEqual(["3", "1", "2"]);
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
