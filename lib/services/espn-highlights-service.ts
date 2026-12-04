import "server-only";

import { unstable_cache } from "next/cache";

import type {
  GameHighlight,
  GameHighlights,
  HighlightFootballLeague,
  HighlightSource,
  HighlightSport,
  Match,
  Team,
} from "@/types/sports";

import { fetchHeader, fetchHeaderDays, type HeaderEvent, type HeaderLeague, type HeaderVideo } from "./espn-scoreboard";
import { upstreamSignal } from "./upstream";

const SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports";

const LEAGUE: Record<HighlightSport, HeaderLeague> = {
  nba: { sport: "basketball", league: "nba" },
  nfl: { sport: "football", league: "nfl" },
  mlb: { sport: "baseball", league: "mlb" },
  nhl: { sport: "hockey", league: "nhl" },
};

const FOOTBALL_SLUG: Record<HighlightFootballLeague, string> = { "la-liga": "esp.1", mls: "usa.1" };

/** A finished game's clips barely change; one still being cut gets more within minutes. */
const REVALIDATE_SECONDS = 600;

/** After a failed read, how long this instance leaves the game alone. */
const RETRY_AFTER_MS = 60_000;
/** Past this many remembered failures, the ones that have run out are dropped. */
const FAILED_KEPT = 200;

/** The most single plays a game's player lists under its recap. */
const MOMENT_LIMIT = 12;

/** "Pacers vs. Cavaliers: Game Highlights", "Full game recap". */
const RECAP = /\b(game highlights|recap)\b/i;

/** How far back a finished game is still looked up for a recap. */
const FLAG_WINDOW_MS = 21 * 86_400_000;

const FINISHED: ReadonlySet<Match["status"]> = new Set<Match["status"]>(["ft", "aet", "pen"]);

type EspnSummary = { videos?: HeaderVideo[] };

export type HighlightGame = HighlightSource & {
  /** ESPN's id for the game: `Match.highlightsId`. */
  eventId: string;
  kickoff: string;
};

const secure = (url: string | undefined): string | undefined => (url?.startsWith("https://") ? url : undefined);

function clipFrom(video: HeaderVideo | undefined): GameHighlight | null {
  if (!video) return null;
  const source = video.links?.source;
  const streamUrl = secure(source?.HLS?.HD?.href ?? source?.HLS?.href);
  const videoUrl = secure(source?.HD?.href ?? source?.href);
  const pageUrl = secure(video.links?.web?.href);
  if (video.id === undefined || !video.headline || !(streamUrl || videoUrl || pageUrl)) return null;
  const published = video.originalPublishDate && !Number.isNaN(Date.parse(video.originalPublishDate));
  return {
    id: String(video.id),
    headline: video.headline,
    ...(video.duration ? { seconds: video.duration } : {}),
    ...(secure(video.thumbnail) ? { thumbnailUrl: video.thumbnail } : {}),
    ...(streamUrl ? { streamUrl } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(pageUrl ? { pageUrl } : {}),
    ...(published ? { publishedAt: video.originalPublishDate } : {}),
  };
}

/**
 * The game's recap and its single plays. The recap is the scores bar's own
 * video — a game's summary often lists the plays and leaves the recap out —
 * and failing that the summary's "Game Highlights". The plays go in the order
 * ESPN published them, which is the order they happened.
 */
function highlightsFrom(summary: EspnSummary, headerVideo?: HeaderVideo): GameHighlights {
  const clips = (summary.videos ?? []).map(clipFrom).filter((clip): clip is GameHighlight => clip !== null);
  const recap = clipFrom(headerVideo) ?? clips.find((clip) => RECAP.test(clip.headline)) ?? null;
  const at = (clip: GameHighlight): number => (clip.publishedAt ? Date.parse(clip.publishedAt) : Infinity);
  const moments = clips
    .filter((clip) => clip.id !== recap?.id && !RECAP.test(clip.headline))
    .map((clip, i) => ({ clip, i }))
    .sort((a, b) => at(a.clip) - at(b.clip) || a.i - b.i)
    .map(({ clip }) => clip)
    .slice(0, MOMENT_LIMIT);
  return { recap, moments };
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
function eventOf(events: DayEvent[], game: { home: string; away: string }): string | undefined {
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

/** Where ESPN keeps the league: `basketball/nba`, `soccer/esp.1`. */
function leagueOf(source: HighlightSource): HeaderLeague {
  return source.sport === "football" ? { sport: "soccer", league: FOOTBALL_SLUG[source.league] } : LEAGUE[source.sport];
}

/**
 * `matches` with ESPN's id on the finished ones it has cut a recap for — what
 * decides whether a game shows "Watch". For a league whose games come from
 * another provider (the NBA from balldontlie, La Liga from football-data):
 * ESPN's own feeds mark theirs as they are read. A request a week of results,
 * at most three; when ESPN fails the games stay unmarked, without a button.
 */
export async function flagHighlights(
  source: HighlightSource,
  matches: Match[],
  teams: ReadonlyMap<string, Team>,
  now: number = Date.now()
): Promise<Match[]> {
  const recent = matches.filter(
    (m) => FINISHED.has(m.status) && !m.highlightsId && now - Date.parse(m.kickoff) <= FLAG_WINDOW_MS
  );
  if (recent.length === 0) return matches;
  const days = recent.map((m) => easternDay(m.kickoff)).sort();
  const events = await fetchHeaderDays(leagueOf(source), days[0], days.at(-1)!).catch((error: unknown) => {
    console.warn(`espn highlights unavailable for ${source.sport}:`, error);
    return [] as HeaderEvent[];
  });
  if (!events.some((e) => e.id && e.date && e.video)) return matches;

  // Matched against every game of the day, then asked whether THAT game has
  // a recap. Looking only among the ones with a video gave Espanyol v
  // Atlético the Clásico's: "Barcelona" and "Madrid" were the nearest left.
  const byDay = new Map<string, Array<DayEvent & { video: boolean }>>();
  for (const e of events) {
    // One event the feed sent broken is that event's loss, not the league's.
    const at = e.id && e.date ? Date.parse(e.date) : Number.NaN;
    if (Number.isNaN(at) || !Array.isArray(e.competitors ?? [])) continue;
    const day = easternDay(e.date!);
    const names = (e.competitors ?? []).map((c) => c.displayName ?? c.name);
    byDay.set(day, [...(byDay.get(day) ?? []), { id: e.id, names, video: Boolean(e.video) }]);
  }
  const wanted = new Set(recent);
  return matches.map((m) => {
    if (!wanted.has(m)) return m;
    const day = byDay.get(easternDay(m.kickoff)) ?? [];
    const id = eventOf(day, {
      home: teams.get(m.homeTeamId)?.name ?? "",
      away: teams.get(m.awayTeamId)?.name ?? "",
    });
    return id && day.some((e) => e.id === id && e.video) ? { ...m, highlightsId: id } : m;
  });
}

async function fetchHighlights(game: HighlightGame): Promise<GameHighlights> {
  const league = leagueOf(game);
  const day = easternDay(game.kickoff);
  // The summary runs past Next's 2 MB fetch-cache entry: only the clips are kept.
  const [summary, events] = await Promise.all([
    fetch(`${SUMMARY_URL}/${league.sport}/${league.league}/summary?event=${game.eventId}`, {
      signal: upstreamSignal(),
      cache: "no-store",
    }).then((res) => {
      if (!res.ok) throw new Error(`espn summary ${res.status} for ${league.league} ${game.eventId}`);
      return res.json() as Promise<EspnSummary>;
    }),
    // The recap rides on the scores bar; without it the summary's own is used.
    fetchHeader(league, day, day).catch(() => [] as HeaderEvent[]),
  ]);
  return highlightsFrom(summary, events.find((e) => e.id === game.eventId)?.video);
}

/** The game as the cache keys it: its day, not the instant the caller sent. */
function keyed(game: HighlightGame): HighlightGame {
  return { ...game, kickoff: `${easternDay(game.kickoff)}T17:00:00Z` };
}

const failedAt = new Map<string, number>();

const cachedHighlights = unstable_cache(fetchHighlights, ["espn:game-highlights:v2"], {
  revalidate: REVALIDATE_SECONDS,
  tags: ["sports:highlights"],
});

/**
 * What there is to watch of a finished game, key-less from ESPN: the recap of
 * the whole game and the single plays cut from it, for the NBA, the NFL, MLB,
 * the NHL and, of football, La Liga and MLS — the leagues ESPN has the
 * pictures of. Read only when a reader opens a game's player, never with the
 * page. Throws when ESPN cannot be read, so a failure is not cached as "no
 * clips" — and remembers the failure for a minute, so a retry on an id ESPN
 * does not know is not two fresh requests each time.
 */
export async function getGameHighlights(game: HighlightGame, now: number = Date.now()): Promise<GameHighlights> {
  const league = leagueOf(game);
  const key = `${league.sport}/${league.league}/${game.eventId}`;
  const failed = failedAt.get(key);
  if (failed !== undefined && now - failed < RETRY_AFTER_MS) {
    throw new Error(`espn highlights for ${key} failed a moment ago, not asked again yet`);
  }
  try {
    // The kickoff only says which day's scores bar to read: kept whole in the key,
    // every instant a caller could send would be its own entry and its own fetch.
    const highlights = await cachedHighlights(keyed(game));
    failedAt.delete(key);
    return highlights;
  } catch (error) {
    if (failedAt.size >= FAILED_KEPT) {
      for (const [k, at] of failedAt) if (now - at >= RETRY_AFTER_MS) failedAt.delete(k);
    }
    failedAt.set(key, now);
    throw error;
  }
}

/** Pure helpers and the failure memory, exported for their tests. */
export const __testing = { highlightsFrom, easternDay, eventOf, keyed, failedAt };
