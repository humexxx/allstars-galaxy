import "server-only";

import { unstable_cache } from "next/cache";

import type { GameHighlight, HighlightFootballLeague, HighlightSource, HighlightSport } from "@/types/sports";

import { fetchHeader, type HeaderLeague } from "./espn-scoreboard";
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

const FOOTBALL_SLUG: Record<HighlightFootballLeague, string> = { "la-liga": "esp.1", mls: "usa.1" };

export type HighlightGame = HighlightSource & {
  /** The feed's id for the game; ESPN's own only for the NFL, MLB and the NHL. */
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

/** Words that tell no two clubs apart: "FC Barcelona" and "Barcelona" are one. */
const FILLER = new Set(["fc", "cf", "sc", "ac", "cd", "ud", "sd", "rcd", "ca", "club", "de", "the"]);

/** A club's name as the words that name it, accents and filler gone. */
function nameWords(name: string | undefined): string[] {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !FILLER.has(word));
}

const shared = (a: string[], b: string[]): number => a.filter((word) => b.includes(word)).length;

type DayEvent = { id?: string; names: Array<string | undefined> };

/**
 * The event of that day the two sides played, whoever a feed calls home.
 *
 * Two providers never spell a club alike ("Club Atlético de Madrid" and
 * "Atlético Madrid", "Portland Trail Blazers" and "Trail Blazers"), so each
 * side must share a word with one of the event's two, and the event sharing
 * the most wins: "Real Madrid" is Real Madrid's game, not Real Sociedad's.
 */
function eventOf(events: DayEvent[], game: Pick<HighlightGame, "home" | "away">): string | undefined {
  const [home, away] = [nameWords(game.home), nameWords(game.away)];
  let best: { id: string; score: number } | undefined;
  for (const event of events) {
    const [a, b] = event.names.map(nameWords);
    if (!event.id || !a || !b) continue;
    const straight = Math.min(shared(home, a), shared(away, b)) > 0 ? shared(home, a) + shared(away, b) : 0;
    const swapped = Math.min(shared(home, b), shared(away, a)) > 0 ? shared(home, b) + shared(away, a) : 0;
    const score = Math.max(straight, swapped);
    if (score > (best?.score ?? 0)) best = { id: event.id, score };
  }
  return best?.id;
}

type EspnDay = { events?: Array<{ id?: string; competitions?: Array<{ competitors?: Array<{ team?: { displayName?: string } }> }> }> };

/** Where ESPN keeps the league: `basketball/nba`, `soccer/esp.1`. */
function leaguePath(game: HighlightSource): string {
  if (game.sport === "football") return `soccer/${FOOTBALL_SLUG[game.league]}`;
  const { sport, league } = LEAGUE[game.sport];
  return `${sport}/${league}`;
}

/**
 * ESPN's id for the game. Its own feeds (the NFL, MLB, the NHL) already carry
 * it; the NBA's games come from balldontlie and most of football's from
 * football-data, so theirs is looked up on the day's scoreboard by the two
 * clubs.
 */
async function espnEventId(game: HighlightGame): Promise<string | undefined> {
  const day = easternDay(game.kickoff);
  if (game.sport === "nba") {
    const events = await fetchHeader(LEAGUE.nba, day, day);
    return eventOf(
      events.map((e) => ({ id: e.id, names: (e.competitors ?? []).map((c) => c.displayName ?? c.name) })),
      game
    );
  }
  if (game.sport === "football") {
    const url = `${SUMMARY_URL}/${leaguePath(game)}/scoreboard?dates=${day.replaceAll("-", "")}`;
    const res = await fetch(url, { signal: upstreamSignal(), cache: "no-store" });
    if (!res.ok) throw new Error(`espn scoreboard ${res.status} on ${url}`);
    const events = ((await res.json()) as EspnDay).events ?? [];
    return eventOf(
      events.map((e) => ({ id: e.id, names: (e.competitions?.[0]?.competitors ?? []).map((c) => c.team?.displayName) })),
      game
    );
  }
  return /^\d+$/.test(game.gameId) ? game.gameId : undefined;
}

async function fetchHighlights(game: HighlightGame): Promise<GameHighlight[]> {
  const eventId = await espnEventId(game);
  if (!eventId) return [];
  // The summary runs past Next's 2 MB fetch-cache entry: only the clips are kept.
  const res = await fetch(`${SUMMARY_URL}/${leaguePath(game)}/summary?event=${eventId}`, {
    signal: upstreamSignal(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`espn summary ${res.status} for ${leaguePath(game)} ${eventId}`);
  return clipsFrom((await res.json()) as EspnSummary);
}

const cachedHighlights = unstable_cache(fetchHighlights, ["espn:game-highlights"], {
  revalidate: REVALIDATE_SECONDS,
  tags: ["sports:highlights"],
});

/**
 * A finished game's highlight clips from ESPN's game summary, key-less: the
 * recap and its single plays, for the NBA, the NFL, MLB, the NHL and, of
 * football, La Liga and MLS — the leagues ESPN has the pictures of. Read only when a reader opens a
 * game's clips, never with the page. Throws when ESPN cannot be read, so a
 * failure is not cached as "no clips".
 */
export async function getGameHighlights(game: HighlightGame): Promise<GameHighlight[]> {
  return cachedHighlights(game);
}

/** Pure helpers, exported for their tests. */
export const __testing = { clipsFrom, easternDay, eventOf };
