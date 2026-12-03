import "server-only";

import { unstable_cache } from "next/cache";

import type { GameHighlight, HighlightSport } from "@/types/sports";

import { fetchHeader, type HeaderEvent, type HeaderLeague } from "./espn-scoreboard";
import { upstreamSignal } from "./upstream";

const SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports";

const LEAGUE: Record<HighlightSport, HeaderLeague> = {
  nba: { sport: "basketball", league: "nba" },
  nfl: { sport: "football", league: "nfl" },
  mlb: { sport: "baseball", league: "mlb" },
  nhl: { sport: "hockey", league: "nhl" },
};

/** A finished game's clips barely change; one still being cut gets more within minutes. */
const REVALIDATE_SECONDS = 600;

/** The most a game's player lists: the recap first, then single plays. */
const CLIP_LIMIT = 8;

/** "Pacers vs. Cavaliers: Game Highlights", "Full game recap". */
const RECAP = /\b(game highlights|recap)\b/i;

type EspnVideo = {
  id?: number | string;
  headline?: string;
  duration?: number;
  thumbnail?: string;
  links?: {
    web?: { href?: string };
    source?: { href?: string; HD?: { href?: string }; HLS?: { href?: string; HD?: { href?: string } } };
  };
};

type EspnSummary = { videos?: EspnVideo[] };

export type HighlightGame = {
  sport: HighlightSport;
  /** The feed's id for the game: ESPN's own, except the NBA's (balldontlie's). */
  gameId: string;
  kickoff: string;
  home: string;
  away: string;
};

const secure = (url: string | undefined): string | undefined => (url?.startsWith("https://") ? url : undefined);

function clipFrom(video: EspnVideo): GameHighlight | null {
  const source = video.links?.source;
  const streamUrl = secure(source?.HLS?.HD?.href ?? source?.HLS?.href);
  const videoUrl = secure(source?.HD?.href ?? source?.href);
  const pageUrl = secure(video.links?.web?.href);
  if (video.id === undefined || !video.headline || !(streamUrl || videoUrl || pageUrl)) return null;
  return {
    id: String(video.id),
    headline: video.headline,
    ...(video.duration ? { seconds: video.duration } : {}),
    ...(secure(video.thumbnail) ? { thumbnailUrl: video.thumbnail } : {}),
    ...(streamUrl ? { streamUrl } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(pageUrl ? { pageUrl } : {}),
  };
}

function clipsFrom(summary: EspnSummary): GameHighlight[] {
  return (summary.videos ?? [])
    .map(clipFrom)
    .filter((clip): clip is GameHighlight => clip !== null)
    // The whole game's recap ahead of its single plays, each kept in ESPN's order.
    .sort((a, b) => Number(RECAP.test(b.headline)) - Number(RECAP.test(a.headline)))
    .slice(0, CLIP_LIMIT);
}

/** The day ESPN files a game under: the US Eastern one, whatever the reader's. */
function easternDay(instant: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(instant));
}

/** "Portland Trail Blazers" and "Trail Blazers" are one club: the last word names it. */
const nickname = (name: string | undefined): string => name?.trim().split(/\s+/).at(-1)?.toLowerCase() ?? "";

/** The event of that day the two sides played, whoever a feed calls home. */
function eventOf(events: HeaderEvent[], game: HighlightGame): string | undefined {
  const sides = [nickname(game.home), nickname(game.away)].sort().join("|");
  return events.find(
    (event) =>
      (event.competitors ?? [])
        .map((c) => nickname(c.displayName ?? c.name))
        .sort()
        .join("|") === sides
  )?.id;
}

/**
 * ESPN's id for the game. Its own feeds (the NFL, MLB, the NHL) already carry
 * it; the NBA's games come from balldontlie, so theirs is looked up on the
 * day's scoreboard by the two clubs.
 */
async function espnEventId(game: HighlightGame): Promise<string | undefined> {
  if (game.sport !== "nba") return /^\d+$/.test(game.gameId) ? game.gameId : undefined;
  const day = easternDay(game.kickoff);
  return eventOf(await fetchHeader(LEAGUE.nba, day, day), game);
}

async function fetchHighlights(game: HighlightGame): Promise<GameHighlight[]> {
  const eventId = await espnEventId(game);
  if (!eventId) return [];
  const { sport, league } = LEAGUE[game.sport];
  // The summary runs past Next's 2 MB fetch-cache entry: only the clips are kept.
  const res = await fetch(`${SUMMARY_URL}/${sport}/${league}/summary?event=${eventId}`, {
    signal: upstreamSignal(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`espn summary ${res.status} for ${league} ${eventId}`);
  return clipsFrom((await res.json()) as EspnSummary);
}

const cachedHighlights = unstable_cache(fetchHighlights, ["espn:game-highlights"], {
  revalidate: REVALIDATE_SECONDS,
  tags: ["sports:highlights"],
});

/**
 * A finished game's highlight clips from ESPN's game summary, key-less: the
 * recap and its single plays, for the NBA, the NFL, MLB and the NHL. ESPN
 * publishes none for football's leagues. Read only when a reader opens a
 * game's clips, never with the page. Throws when ESPN cannot be read, so a
 * failure is not cached as "no clips".
 */
export async function getGameHighlights(game: HighlightGame): Promise<GameHighlight[]> {
  return cachedHighlights(game);
}

/** Pure helpers, exported for their tests. */
export const __testing = { clipsFrom, easternDay, eventOf };
