import "server-only";

import { NBA_DATA } from "@/lib/data/sports/nba";
import { headerBroadcasts } from "@/lib/sports/espn-broadcasts";
import { espnImage } from "@/lib/sports/espn-images";
import { calendarDayInTimeZone } from "@/lib/utils/date";
import type {
  BracketMatch,
  BracketRound,
  BracketRoundId,
  Match,
  MatchStatus,
  NbaChampion,
  NbaConference,
  NbaCup,
  NbaCupGroup,
  NbaCupGroupRow,
  NbaData,
  NbaStanding,
  Team,
} from "@/types/sports";
import {
  fetchHeader,
  headerNote,
  isoDay,
  shiftDay,
  weekChunks,
  type HeaderCompetitor,
  type HeaderEvent,
  type HeaderLeague,
} from "./espn-scoreboard";
import { fetchEspnJson } from "./espn-site";
import { flagHighlights } from "./espn-highlights-service";
import { cachedFeed, upstreamSignal } from "./upstream";

const BASE_URL = "https://api.balldontlie.io/v1";
const ESPN_STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings";
const ESPN_NBA: HeaderLeague = { sport: "basketball", league: "nba" };
const REVALIDATE_SECONDS = 300;
/**
 * The free tier allows five requests a minute, shared by everyone looking at
 * the page. One window per refresh keeps a cold cache inside that no matter
 * what time of year it is — three separate windows was enough to earn a 429
 * on its own.
 */
const PAGE_SIZE = 100;
/**
 * Three weeks of a season is two pages or so; the next is read only when the
 * one before says there is one, and three pages a refresh every five minutes
 * stays inside the five a minute.
 */
const MAX_PAGES = 3;
/** In season: two weeks back, for the list's earlier days, and a week ahead. */
const IN_SEASON_DAYS_BEHIND = 14;
const IN_SEASON_DAYS_AHEAD = 7;
/**
 * What the view lists: two weeks of results up to the latest one (the list
 * opens on the latest night and the clock brings in the rest a few nights a
 * tap) and the week of fixtures from the next one, never fewer than six of
 * either. By nights, because six games was one busy night and the list showed
 * today and nothing after it; at least six, because a finals series plays
 * every other night and a few nights of it was its last game or two.
 */
const RESULT_DAYS = 14;
const FIXTURE_DAYS = 7;
const MIN_LISTED = 6;
const DAY_MS = 86_400_000;
/** Out of season: far enough ahead to reach October's opener. */
const OFF_SEASON_AHEAD_DAYS = 130;

type BdlTeam = {
  id: number;
  full_name: string;
  name: string;
  abbreviation: string;
  conference: string;
  city?: string;
};

type BdlGame = {
  id: number;
  date: string;
  datetime: string | null;
  season: number;
  status: string;
  status_state: string;
  postseason: boolean;
  postponed: boolean;
  home_team_score: number;
  visitor_team_score: number;
  home_team: BdlTeam;
  visitor_team: BdlTeam;
};

/**
 * The NBA labels a season by the year it starts in, so "2026" is 2026–27.
 * Before October the season under way (or just finished) is the previous one;
 * it flips on Oct 1, the day ESPN's own season starts.
 */
function currentSeason(today: Date): number {
  return today.getUTCMonth() >= 9 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
}

function seasonLabel(season: number): string {
  return `${season}–${String((season + 1) % 100).padStart(2, "0")}`;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shift(from: Date, days: number): Date {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/**
 * The dates to ask for, as one page of at most a hundred games.
 *
 * A page is the OLDEST hundred games in the range, so the range has to be
 * small enough for today to be inside that page. The old ±130 days only
 * worked out of season: from November its hundred games stopped at the first
 * fortnight of the season, and the "latest results" froze there with no
 * fixtures at all. In season the games are nightly, so a few days either side
 * is plenty. Between the finals (mid-June) and the opener the nearest games
 * are months apart, so that range starts at June 1 — the finals, never a
 * March night — and runs on to the opener. It ends on October 20, the
 * earliest opener of late: the long range runs to three pages once the season
 * is on, and three pages beside production's own refreshes earned a 429 on
 * the five a minute, which froze the cards on games already played.
 */
function gameWindow(today: Date): { start: string; end: string } {
  const month = today.getUTCMonth();
  const day = today.getUTCDate();
  const offSeason =
    (month === 5 && day >= 15) || month === 6 || month === 7 || month === 8 || (month === 9 && day < 20);
  if (!offSeason) {
    return {
      start: iso(shift(today, -IN_SEASON_DAYS_BEHIND)),
      end: iso(shift(today, IN_SEASON_DAYS_AHEAD)),
    };
  }
  return {
    start: `${today.getUTCFullYear()}-06-01`,
    end: iso(shift(today, OFF_SEASON_AHEAD_DAYS)),
  };
}

/**
 * The free tier allows five requests a minute per key, shared by production,
 * previews and every dev server. A request sent into a refused minute only
 * earns another 429, so a 429 is remembered until the provider says to retry.
 */
const budget = { spentUntil: 0 };

function noteBudget(res: Response, now = Date.now()): void {
  if (res.status !== 429) return;
  const retry = Number(res.headers.get("retry-after"));
  budget.spentUntil = now + (Number.isFinite(retry) && retry > 0 ? retry : 60) * 1000;
}

async function fetchBdl<T>(path: string): Promise<T> {
  const token = process.env.BALLDONTLIE_API_KEY;
  if (!token) throw new Error("BALLDONTLIE_API_KEY not configured");
  if (Date.now() < budget.spentUntil) throw new Error(`balldontlie minute spent, skipped ${path}`);
  const res = await fetch(`${BASE_URL}${path}`, {
    signal: upstreamSignal(),
    headers: { Authorization: token },
    next: { revalidate: REVALIDATE_SECONDS },
  });
  noteBudget(res);
  if (!res.ok) throw new Error(`balldontlie ${res.status} on ${path}`);
  return (await res.json()) as T;
}

/**
 * Team colours, the badge behind each logo and the whole badge for a team
 * without one.
 *
 * Without them every badge is the same grey monogram and a scoreboard reads as
 * twelve identical circles. Keyed by the abbreviation the API returns.
 *
 * Houston, Toronto, Utah and New Orleans draw their mark in the club colour
 * itself — red on red, purple on navy, navy on navy — and on that disc it
 * vanished. Theirs is white, the surface ESPN draws its logos for.
 */
const TEAM_COLORS: Record<string, string> = {
  ATL: "#E03A3E", BOS: "#007A33", BKN: "#000000", CHA: "#1D1160",
  CHI: "#CE1141", CLE: "#860038", DAL: "#00538C", DEN: "#0E2240",
  DET: "#C8102E", GSW: "#1D428A", HOU: "#FFFFFF", IND: "#002D62",
  LAC: "#C8102E", LAL: "#552583", MEM: "#5D76A9", MIA: "#98002E",
  MIL: "#00471B", MIN: "#0C2340", NOP: "#FFFFFF", NYK: "#006BB6",
  OKC: "#007AC1", ORL: "#0077C0", PHI: "#006BB6", PHX: "#1D1160",
  POR: "#E03A3E", SAC: "#5A2D81", SAS: "#C4CED4", TOR: "#FFFFFF",
  UTA: "#FFFFFF", WAS: "#002B5C",
};

/**
 * Teams are keyed by abbreviation, not balldontlie's numeric id, so the ESPN
 * table below can be joined onto the same teams.
 */
function teamFrom(t: BdlTeam): Team {
  return {
    id: t.abbreviation,
    name: t.full_name,
    shortName: t.name,
    code: t.abbreviation,
    logoUrl: logoFor(t.abbreviation),
    primaryColor: TEAM_COLORS[t.abbreviation],
  };
}

/**
 * `status` is either a kickoff timestamp (scheduled) or a word — "Final",
 * "Postponed", or a live clock like "Q3 4:21".
 */
function statusFrom(game: BdlGame): MatchStatus {
  if (game.postponed) return "postponed";
  switch (game.status_state) {
    case "final":
      return "ft";
    case "in":
      return "live";
    default:
      return "scheduled";
  }
}

function matchFrom(game: BdlGame): Match {
  // "in" is a game in progress — it has a score too, or a live tile is blank.
  const played = game.status_state === "final" || game.status_state === "in";
  return {
    id: String(game.id),
    homeTeamId: game.home_team.abbreviation,
    awayTeamId: game.visitor_team.abbreviation,
    homeScore: played ? game.home_team_score : null,
    awayScore: played ? game.visitor_team_score : null,
    // No time yet: noon UTC is the same calendar day from UTC-11 to UTC+11,
    // where midnight printed as the day before across the Americas.
    kickoff: game.datetime ?? `${game.date}T12:00:00Z`,
    status: statusFrom(game),
    stageLabel: game.postseason ? "Playoffs" : undefined,
  };
}

async function gamesIn(start: string, end: string): Promise<BdlGame[]> {
  const games: BdlGame[] = [];
  let cursor: number | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchBdl<{ data: BdlGame[]; meta?: { next_cursor?: number } }>(
      `/games?per_page=${PAGE_SIZE}&start_date=${start}&end_date=${end}` +
        (cursor ? `&cursor=${cursor}` : "")
    );
    games.push(...(res.data ?? []));
    cursor = res.meta?.next_cursor;
    if (!cursor) break;
  }
  return games;
}

/**
 * The last results and the next fixtures, whatever the calendar says, in
 * kickoff order.
 *
 * In season that is a handful of days either side of today. Out of season the
 * nearest games are weeks away — October's opener ahead, a preseason behind
 * that is ESPN's, not balldontlie's — so the trimming happens here rather than
 * in a second request.
 */
function recentAndNext(games: Match[]): Match[] {
  const sorted = [...games].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  // By state, not by date: on a ten-game night "today's games" filled every
  // recent slot with fixtures that had not tipped off yet.
  const played = sorted.filter((g) => g.status === "ft");
  const ahead = sorted.filter((g) => g.status !== "ft" && g.status !== "cancelled");
  const at = (g: Match): number => Date.parse(g.kickoff);
  const latest = played.at(-1);
  const next = ahead[0];
  const recent = latest ? played.filter((g) => at(latest) - at(g) < RESULT_DAYS * DAY_MS).length : 0;
  const soon = next ? ahead.filter((g) => at(g) - at(next) < FIXTURE_DAYS * DAY_MS).length : 0;
  const kept = new Set([
    ...played.slice(-Math.max(MIN_LISTED, recent)),
    ...ahead.slice(0, Math.max(MIN_LISTED, soon)),
  ]);
  return sorted.filter((g) => kept.has(g));
}

/**
 * When `season`'s first regular-season game starts, while none of its games
 * has been played. Undefined from the opener on, which is what closes the
 * preseason and the champion's line.
 *
 * Only off a page that starts before the season does (`from`, before Oct 1):
 * in season the page is a few nights either side of today, and across the
 * All-Star break every game on it is still to come, so its first was read as
 * the opener in the middle of February.
 */
function tipOffFrom(games: BdlGame[], season: number, from: string): string | undefined {
  if (from >= `${season}-10-01`) return undefined;
  if (games.some((g) => g.status_state === "final" || g.status_state === "in")) return undefined;
  const first = games
    .filter((g) => !g.postseason && !g.postponed)
    .sort((a, b) => Date.parse(a.datetime ?? a.date) - Date.parse(b.datetime ?? b.date))[0];
  // A date-only fallback stays a calendar day; a made-up UTC midnight would
  // print as the day before anywhere west of Greenwich.
  return first ? (first.datetime ?? first.date) : undefined;
}

/**
 * `season`'s champion, off its last postseason game on the page — no request
 * of its own. The page starts at June 1 until the new season is a week old
 * and the finals start in June, so the series is all there; if it is not, the
 * score is left out rather than printed short.
 */
function championFrom(page: BdlGame[], season: number): { champion: NbaChampion; team: BdlTeam } | undefined {
  const postseason = page
    .filter((g) => g.season === season && g.postseason && g.status_state === "final")
    .sort((a, b) => Date.parse(a.datetime ?? a.date) - Date.parse(b.datetime ?? b.date));
  const last = postseason[postseason.length - 1];
  if (!last || last.home_team_score === last.visitor_team_score) return undefined;
  const [winner, loser] =
    last.home_team_score > last.visitor_team_score
      ? [last.home_team, last.visitor_team]
      : [last.visitor_team, last.home_team];
  const sides = new Set([winner.abbreviation, loser.abbreviation]);
  const series = postseason.filter(
    (g) => sides.has(g.home_team.abbreviation) && sides.has(g.visitor_team.abbreviation)
  );
  const wins = series.filter((g) =>
    g.home_team_score > g.visitor_team_score
      ? g.home_team.abbreviation === winner.abbreviation
      : g.visitor_team.abbreviation === winner.abbreviation
  ).length;
  const beaten = loser.city ?? loser.full_name;
  return {
    champion: {
      season: seasonLabel(season),
      teamId: winner.abbreviation,
      summary:
        wins === WINS_TO_ADVANCE
          ? `${winner.full_name}, ${wins}–${series.length - wins} over ${beaten}`
          : `${winner.full_name} over ${beaten}`,
    },
    team: winner,
  };
}

type EspnStandingEntry = {
  team?: { abbreviation?: string; displayName?: string; shortDisplayName?: string };
  stats?: Array<{ name?: string; type?: string; displayValue?: string; value?: number }>;
};

type EspnStandings = {
  children?: Array<{ abbreviation?: string; standings?: { entries?: EspnStandingEntry[] } }>;
};

/** Where ESPN's abbreviation is not the one balldontlie uses. */
export const ESPN_TO_BDL: Record<string, string> = {
  GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS",
};

export const BDL_TO_ESPN: Record<string, string> = Object.fromEntries(
  Object.entries(ESPN_TO_BDL).map(([espn, bdl]) => [bdl, espn])
);

/**
 * ESPN's logo for a team, by balldontlie's abbreviation — for the games and
 * the table alike.
 *
 * balldontlie serves no logos. ESPN's files are named after ESPN's own
 * abbreviation, so the six teams it spells its own way ("gs", "no", "ny",
 * "sa", "utah", "wsh") go through `BDL_TO_ESPN`; they are the very files
 * ESPN's standings carry, and all thirty answer. Only for a team in
 * `TEAM_COLORS`: for anybody else, an exhibition side, the guess would 404.
 */
function logoFor(code: string): string | undefined {
  if (!TEAM_COLORS[code]) return undefined;
  const slug = (BDL_TO_ESPN[code] ?? code).toLowerCase();
  return espnImage(`https://a.espncdn.com/i/teamlogos/nba/500/${slug}.png`);
}

function espnStat(entry: EspnStandingEntry, key: string): { value: number; display: string } {
  const found = entry.stats?.find((s) => s.name === key || s.type === key);
  const display = found?.displayValue ?? "";
  const value = typeof found?.value === "number" ? found.value : Number(display);
  return { value: Number.isFinite(value) ? value : 0, display };
}

/**
 * Both conference tables from ESPN, joined onto balldontlie's teams.
 *
 * balldontlie's free tier serves no /standings, and deriving a table would
 * take a request per hundred games. ESPN's public standings need no key and
 * cost nothing from balldontlie's five a minute.
 *
 * Before the opener ESPN lists all thirty at 0–0 in its own team order, which
 * put New Orleans top of the West in bold. Nobody has played, so there is no
 * table: empty, the view says when it starts.
 */
function standingsFrom(json: EspnStandings): { standings: NbaStanding[]; teams: Team[] } {
  const standings: NbaStanding[] = [];
  const teams: Team[] = [];
  for (const group of json.children ?? []) {
    const conference: NbaConference | null =
      group.abbreviation === "East" ? "east" : group.abbreviation === "West" ? "west" : null;
    if (!conference) continue;
    const rows = (group.standings?.entries ?? [])
      .map((entry) => {
        const espnCode = entry.team?.abbreviation;
        if (!espnCode) return null;
        const code = ESPN_TO_BDL[espnCode] ?? espnCode;
        const won = espnStat(entry, "wins").value;
        const lost = espnStat(entry, "losses").value;
        const behind = espnStat(entry, "gamesBehind");
        teams.push({
          id: code,
          name: entry.team?.displayName ?? code,
          shortName: entry.team?.shortDisplayName ?? code,
          code,
          logoUrl: logoFor(code),
          primaryColor: TEAM_COLORS[code],
        });
        return {
          seed: espnStat(entry, "playoffSeed").value,
          row: {
            position: 0,
            teamId: code,
            conference,
            played: won + lost,
            won,
            drawn: 0,
            lost,
            goalsFor: espnStat(entry, "pointsFor").value,
            goalsAgainst: espnStat(entry, "pointsAgainst").value,
            points: 0,
            winPct: espnStat(entry, "winPercent").value,
            // "-" for the leader.
            gamesBehind: behind.display === "-" ? 0 : behind.value,
            streak: espnStat(entry, "streak").display || "—",
            last10: espnStat(entry, "lasttengames").display || "—",
          } satisfies NbaStanding,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
    const seeded = rows.every((r) => r.seed > 0);
    rows
      .sort((a, b) => (seeded ? a.seed - b.seed : b.row.winPct - a.row.winPct))
      .forEach(({ row }, i) => standings.push({ ...row, position: i + 1 }));
  }
  if (standings.every((s) => s.played === 0)) return { standings: [], teams: [] };
  return { standings, teams };
}

/**
 * The table for the season being shown. ESPN names a season by the year it
 * ends in (2025–26 is 2026), and `seasontype=2` keeps the preseason's
 * exhibition records out of it.
 */
async function fetchStandings(season: number): Promise<EspnStandings> {
  return fetchEspnJson<EspnStandings>(
    "espn nba standings",
    `${ESPN_STANDINGS_URL}?season=${season + 1}&seasontype=2`
  );
}

/** The scores bar's side, with what only the NBA's postseason carries. */
type EspnHeaderCompetitor = HeaderCompetitor & {
  /** This team's series record once the game is over, "3-1". */
  seriesRecord?: string;
  recordStats?: { playoffSeed?: { value?: number } };
};

/**
 * `seasonType` "5" is the play-in; `note` reads "East 1st Round - Game 1",
 * "West Semifinals - Game 4", "NBA Finals - Game 7".
 */
type EspnHeaderEvent = Omit<HeaderEvent, "competitors"> & { competitors?: EspnHeaderCompetitor[] };

async function fetchNbaHeader(from: string, to: string): Promise<EspnHeaderEvent[]> {
  return fetchHeader(ESPN_NBA, from, to);
}

type NbaPlayoffs = { rounds: BracketRound[]; teams: Team[] };

const PRESEASON = "1";
const POSTSEASON = "3";
const WINS_TO_ADVANCE = 4;
/**
 * The postseason's dates, wider than any finals: the regular season's last
 * nights and the play-in come back too and are dropped by season type. Two
 * requests, as the scores bar takes 62 days at most; ~110 postseason games
 * in all keeps each well under its ~215-game ceiling.
 */
const PLAYOFF_SPANS = [
  { from: "04-10", to: "06-10" },
  { from: "06-11", to: "07-31" },
] as const;

/** A side of ESPN's scoreboard as a team, by balldontlie's abbreviation. */
function headerTeam(c: EspnHeaderCompetitor | undefined, code: string): Team {
  return {
    id: code,
    name: c?.displayName ?? code,
    shortName: c?.name ?? code,
    code,
    logoUrl: logoFor(code),
    primaryColor: TEAM_COLORS[code],
  };
}

const PLAYOFF_ROUNDS: ReadonlyArray<{ id: BracketRoundId; label: string; size: number }> = [
  { id: "round-of-16", label: "First Round", size: 8 },
  { id: "quarter-final", label: "Conference Semifinals", size: 4 },
  { id: "semi-final", label: "Conference Finals", size: 2 },
  { id: "final", label: "NBA Finals", size: 1 },
];

const PLAYOFF_NOTE = /^(?:(East|West) (1st Round|Semifinals|Finals)|NBA Finals)\b/;
const ROUND_BY_NOTE: Record<string, number> = { "1st Round": 0, Semifinals: 1, Finals: 2 };

/** A conference's first round top to bottom, by its higher seed: 1v8, 4v5, 3v6, 2v7. */
const FIRST_ROUND_SLOT: Record<number, number> = { 1: 0, 4: 1, 3: 2, 2: 3 };

/**
 * The year whose postseason to read, or null when there cannot be one — and
 * then there is no request at all.
 *
 * Only ever the bracket of the season being shown: by the calendar, from the
 * regular season's last week to the end of June, and beyond that while the
 * page still holds that season's postseason games — all summer, when the
 * finals are the season's last results. On Oct 1 the season shown moves on,
 * and the tab locks until the next play-in. It used to lock once a later
 * season's openers reached the page, which in August hid the bracket while
 * the heading still named the season it belonged to.
 */
function playoffYear(today: Date, page: BdlGame[], season: number): number | null {
  if (page.some((g) => g.season === season && g.postseason)) return season + 1;
  const month = today.getUTCMonth();
  const inWindow = (month === 3 && today.getUTCDate() >= 10) || month === 4 || month === 5;
  return inWindow ? season + 1 : null;
}

/**
 * Every span or none: a bracket missing a span's games would count its series
 * short, and be cached over the last whole one.
 */
async function fetchPlayoffs(year: number): Promise<EspnHeaderEvent[]> {
  const spans = await Promise.all(
    PLAYOFF_SPANS.map((s) => fetchNbaHeader(`${year}-${s.from}`, `${year}-${s.to}`))
  );
  return spans.flat();
}

type NbaPreseason = { games: Match[]; teams: Team[] };

const NO_PRESEASON: NbaPreseason = { games: [], teams: [] };

/**
 * The preseason so far, from Oct 1 through tomorrow (a late tip-off is
 * tomorrow in UTC). balldontlie's free tier has none of it. Never more than a
 * few weeks: ESPN answers a span much over five months with nothing at all.
 */
async function fetchPreseason(season: number, through: Date): Promise<EspnHeaderEvent[]> {
  return fetchNbaHeader(`${season}-10-01`, iso(through));
}

function preseasonStatus(type: { name?: string; state?: string } | undefined): MatchStatus {
  if (type?.name === "STATUS_CANCELED") return "cancelled";
  if (type?.name === "STATUS_POSTPONED") return "postponed";
  if (type?.state === "post") return "ft";
  if (type?.state === "in") return "live";
  return "scheduled";
}

function headerScore(c: EspnHeaderCompetitor | undefined): number | null {
  const score = Number(c?.score);
  return c?.score !== undefined && Number.isFinite(score) ? score : null;
}

/**
 * ESPN's preseason games as matches. The rest of the range — the opener when
 * "tomorrow" reaches it — is dropped by season type. A side that is not an
 * NBA team (the London Lions) has no logo to guess and keeps a monogram.
 */
function preseasonFrom(events: EspnHeaderEvent[]): NbaPreseason {
  const games: Match[] = [];
  const teams = new Map<string, Team>();
  for (const event of events) {
    if (String(event.seasonType) !== PRESEASON || !event.id || !event.date) continue;
    const home = event.competitors?.find((c) => c.homeAway === "home");
    const away = event.competitors?.find((c) => c.homeAway === "away");
    const homeId = playoffTeamId(home);
    const awayId = playoffTeamId(away);
    if (!homeId || !awayId) continue;
    if (!teams.has(homeId)) teams.set(homeId, headerTeam(home, homeId));
    if (!teams.has(awayId)) teams.set(awayId, headerTeam(away, awayId));
    const status = preseasonStatus(event.fullStatus?.type);
    const played = status === "ft" || status === "live";
    const broadcasts = headerBroadcasts(event);
    games.push({
      id: `espn-${event.id}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeScore: played ? headerScore(home) : null,
      awayScore: played ? headerScore(away) : null,
      kickoff: event.date,
      status,
      stageLabel: "Preseason",
      ...(broadcasts.length > 0 ? { broadcasts } : {}),
    });
  }
  return { games, teams: [...teams.values()] };
}

type PlayoffSide = {
  teamId: string | null;
  seed: number | null;
  won: boolean;
  seriesWins: number | null;
  /** This side's points in the game; null before it is played. */
  points: number | null;
};

type PlayoffGame = {
  round: number;
  conference: NbaConference | null;
  date: string;
  played: boolean;
  canceled: boolean;
  /** Home, then away. */
  sides: [PlayoffSide, PlayoffSide];
};

type Series = {
  round: number;
  conference: NbaConference | null;
  /** In the order they first appear: game one's home side first. */
  teamIds: string[];
  seeds: Map<string, number>;
  games: PlayoffGame[];
};

type Slot = {
  series?: Series;
  /** Its winner may be written into the next round before ESPN draws it. */
  trusted: boolean;
};

type Tie = {
  match: BracketMatch;
  /** Everyone in the tie, to find which later tie its winner went on to. */
  teamIds: string[];
  trusted: boolean;
};

function stageOf(note: string | undefined): Pick<PlayoffGame, "round" | "conference"> | null {
  const m = note?.match(PLAYOFF_NOTE);
  if (!m) return null;
  if (!m[1]) return { round: 3, conference: null };
  return { round: ROUND_BY_NOTE[m[2]], conference: m[1] === "East" ? "east" : "west" };
}

/** An undecided slot comes back as a "TBD" team. */
function playoffTeamId(c: EspnHeaderCompetitor | undefined): string | null {
  const code = c?.abbreviation;
  if (!code || code === "TBD") return null;
  return ESPN_TO_BDL[code] ?? code;
}

function sideFrom(c: EspnHeaderCompetitor | undefined): PlayoffSide {
  const seed = c?.recordStats?.playoffSeed?.value;
  const record = c?.seriesRecord?.match(/^(\d+)-\d+$/);
  return {
    teamId: playoffTeamId(c),
    seed: typeof seed === "number" && seed > 0 ? seed : null,
    won: c?.winner === true,
    seriesWins: record ? Number(record[1]) : null,
    points: headerScore(c),
  };
}

/**
 * One game per series it belongs to: a team plays one series a round, so a
 * game joins whichever series of its round already has either team in it.
 */
function seriesFrom(games: PlayoffGame[]): Series[] {
  const all: Series[] = [];
  for (const game of [...games].sort((a, b) => a.date.localeCompare(b.date))) {
    const known = game.sides.flatMap((s) => (s.teamId ? [s.teamId] : []));
    if (known.length === 0) continue;
    let series = all.find(
      (s) =>
        s.round === game.round &&
        s.conference === game.conference &&
        known.some((id) => s.teamIds.includes(id))
    );
    if (!series) {
      series = { round: game.round, conference: game.conference, teamIds: [], seeds: new Map(), games: [] };
      all.push(series);
    }
    series.games.push(game);
    for (const side of game.sides) {
      if (!side.teamId) continue;
      if (!series.teamIds.includes(side.teamId)) series.teamIds.push(side.teamId);
      if (side.seed !== null) series.seeds.set(side.teamId, side.seed);
    }
  }
  return all;
}

/** ESPN's own count, off the last game played — it already includes that game. */
function recordedWins(game: PlayoffGame | undefined): Map<string, number> | null {
  if (!game) return null;
  const wins = new Map<string, number>();
  for (const side of game.sides) {
    if (!side.teamId || side.seriesWins === null) return null;
    wins.set(side.teamId, side.seriesWins);
  }
  return wins;
}

function countedWins(teamIds: string[], played: PlayoffGame[]): Map<string, number> {
  const wins = new Map(teamIds.map((id) => [id, 0]));
  for (const game of played) {
    const winner = game.sides.find((s) => s.won)?.teamId;
    if (winner) wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }
  return wins;
}

/** "nba-round-of-16-east-0" … "nba-final": a slot keeps its id while its tie fills in. */
function tieId(round: number, k: number): string {
  const { id, size } = PLAYOFF_ROUNDS[round];
  if (size === 1) return `nba-${id}`;
  const half = size / 2;
  return `nba-${id}-${k < half ? "east" : "west"}-${k % half}`;
}

/**
 * Where each series of a round sits. The first round goes by its higher seed;
 * every later one by the earlier ties its teams came out of. A series that
 * fits neither way takes the first free slot of its half.
 *
 * Only a first-round series placed by its seed is trusted to carry its winner
 * on: placed blind, it may sit beside the wrong neighbour. Later on that
 * cannot happen — a conference has two semifinals and one final.
 */
function placeSeries(round: number, list: Series[], previous: Tie[]): Slot[] {
  const { size } = PLAYOFF_ROUNDS[round];
  const slots: Slot[] = Array.from({ length: size }, () => ({ trusted: round > 0 }));
  const half = (conference: NbaConference | null): number[] => {
    if (size === 1) return [0];
    const start = conference === "west" ? size / 2 : 0;
    return Array.from({ length: size / 2 }, (_, i) => start + i);
  };
  const preferred = (series: Series): number | undefined => {
    const own = half(series.conference);
    if (round === 0) {
      const seed = Math.min(...series.teamIds.map((id) => series.seeds.get(id) ?? Infinity));
      const k = FIRST_ROUND_SLOT[seed];
      return k === undefined ? undefined : own[k];
    }
    return own.find((k) =>
      [previous[2 * k], previous[2 * k + 1]].some((feeder) =>
        feeder?.teamIds.some((id) => series.teamIds.includes(id))
      )
    );
  };

  const loose: Series[] = [];
  for (const series of list) {
    const k = preferred(series);
    if (k !== undefined && !slots[k].series) slots[k] = { series, trusted: true };
    else loose.push(series);
  }
  for (const series of loose) {
    const k = half(series.conference).find((i) => !slots[i].series);
    if (k !== undefined) slots[k] = { series, trusted: round > 0 };
  }
  return slots;
}

/**
 * One series as a tie, its score in wins.
 *
 * The team that came out of the upper feeder is "home", so the tree keeps
 * its shape — East above West, 1v8 above 4v5 — and a tie ESPN has not drawn
 * yet already names the winners it is waiting for. In the first round, with
 * no feeders, that is the higher seed.
 */
function tieFrom(id: string, slot: Slot, upper: Tie | undefined, lower: Tie | undefined): Tie {
  const { series } = slot;
  const teamIds = [...(series?.teamIds ?? [])].sort(
    (a, b) => (series?.seeds.get(a) ?? Infinity) - (series?.seeds.get(b) ?? Infinity)
  );
  const carried = (feeder: Tie | undefined): string | null =>
    feeder?.trusted ? (feeder.match.winnerTeamId ?? null) : null;
  const fromUpper = teamIds.find((t) => upper?.teamIds.includes(t));
  const fromLower = teamIds.find((t) => lower?.teamIds.includes(t));
  const rest = teamIds.filter((t) => t !== fromUpper && t !== fromLower);
  const home = fromUpper ?? rest.shift() ?? carried(upper);
  const away = fromLower ?? rest.shift() ?? carried(lower);

  const games = series?.games ?? [];
  const played = games.filter((g) => g.played && !g.canceled);
  const last = played[played.length - 1];
  const wins = recordedWins(last) ?? countedWins(teamIds, played);
  const winner = [...wins].find(([, n]) => n >= WINS_TO_ADVANCE)?.[0] ?? null;
  const next = games.find((g) => !g.played && !g.canceled);
  const date = winner ? last?.date : (next ?? last)?.date;
  const score = (team: string | null): number | null =>
    played.length > 0 && team ? (wins.get(team) ?? 0) : null;

  return {
    match: {
      id,
      homeTeamId: home,
      awayTeamId: away,
      homeScore: score(home),
      awayScore: score(away),
      winnerTeamId: winner,
      ...(date ? { date } : {}),
      bestOf: 7,
      games: games
        .filter((g) => !g.canceled)
        .map((g) => {
          const points = (team: string | null): number | null =>
            g.played ? (g.sides.find((s) => s.teamId === team)?.points ?? null) : null;
          return { date: g.date, homeScore: points(home), awayScore: points(away) };
        }),
    },
    teamIds: teamIds.length > 0 ? teamIds : [home, away].filter((t): t is string => t !== null),
    trusted: slot.trusted,
  };
}

/**
 * The postseason as a bracket of best-of-seven series, plus every team in it.
 *
 * Each round is ordered the way `KnockoutBracket` pairs them: the East half
 * then the West, the two ties feeding a later one side by side. Once the
 * first round is known so is the rest of the tree, so the later rounds are
 * there from the start, TBD until their teams are. No postseason game, no
 * rounds. The play-in is a season type of its own and never part of it.
 */
function playoffsFrom(events: EspnHeaderEvent[]): NbaPlayoffs {
  const games: PlayoffGame[] = [];
  const teams = new Map<string, Team>();
  for (const event of events) {
    if (String(event.seasonType) !== POSTSEASON || !event.date) continue;
    const stage = stageOf(event.note);
    if (!stage) continue;
    const home = event.competitors?.find((c) => c.homeAway === "home");
    const away = event.competitors?.find((c) => c.homeAway === "away");
    for (const c of [home, away]) {
      const code = playoffTeamId(c);
      if (code && !teams.has(code)) teams.set(code, headerTeam(c, code));
    }
    const status = event.fullStatus?.type;
    games.push({
      ...stage,
      date: event.date,
      played: status?.state === "post",
      canceled: status?.name === "STATUS_CANCELED",
      sides: [sideFrom(home), sideFrom(away)],
    });
  }

  const series = seriesFrom(games);
  if (series.length === 0) return { rounds: [], teams: [] };

  const first = Math.min(...series.map((s) => s.round));
  const rounds: BracketRound[] = [];
  let previous: Tie[] = [];
  PLAYOFF_ROUNDS.forEach((round, r) => {
    if (r < first) return;
    const ties = placeSeries(r, series.filter((s) => s.round === r), previous).map((slot, k) =>
      tieFrom(tieId(r, k), slot, previous[2 * k], previous[2 * k + 1])
    );
    rounds.push({ id: round.id, label: round.label, matches: ties.map((t) => t.match) });
    previous = ties;
  });
  return { rounds, teams: [...teams.values()] };
}

/** A game's national channels on ESPN, to join onto balldontlie's game. */
type NbaChannels = {
  homeTeamId: string;
  awayTeamId: string;
  startsAt: string;
  broadcasts: string[];
};

/** Yesterday (a late tip-off is tomorrow in UTC) through the week of fixtures listed. */
const CHANNEL_DAYS = { behind: 1, ahead: FIXTURE_DAYS + 1 };
/**
 * balldontlie's tip-off is a bare date at noon UTC when it has no time yet,
 * up to half a day off ESPN's; a playoff pair plays again two nights later.
 */
const CHANNEL_MATCH_MS = 36 * 3_600_000;

/**
 * The national channels of the games in the days around `from`, from the
 * scores bar's feed: balldontlie has none. One request for the whole range.
 */
async function fetchChannels(from: string): Promise<EspnHeaderEvent[]> {
  return fetchNbaHeader(from, shiftDay(from, CHANNEL_DAYS.behind + CHANNEL_DAYS.ahead));
}

function channelsFrom(events: EspnHeaderEvent[]): NbaChannels[] {
  const channels: NbaChannels[] = [];
  for (const event of events) {
    const broadcasts = headerBroadcasts(event);
    const home = playoffTeamId(event.competitors?.find((c) => c.homeAway === "home"));
    const away = playoffTeamId(event.competitors?.find((c) => c.homeAway === "away"));
    if (broadcasts.length === 0 || !home || !away || !event.date) continue;
    channels.push({ homeTeamId: home, awayTeamId: away, startsAt: event.date, broadcasts });
  }
  return channels;
}

/** Each game with the channels of ESPN's game between the same sides, nearest in time. */
function withChannels(games: Match[], channels: NbaChannels[]): Match[] {
  if (channels.length === 0) return games;
  return games.map((game) => {
    if (game.broadcasts) return game;
    const at = Date.parse(game.kickoff);
    let best: NbaChannels | undefined;
    for (const c of channels) {
      if (c.homeTeamId !== game.homeTeamId || c.awayTeamId !== game.awayTeamId) continue;
      const off = Math.abs(Date.parse(c.startsAt) - at);
      if (off <= CHANNEL_MATCH_MS && (!best || off < Math.abs(Date.parse(best.startsAt) - at))) best = c;
    }
    return best ? { ...game, broadcasts: best.broadcasts } : game;
  });
}

/**
 * balldontlie's games for the season shown: the part of the feed with one
 * cache entry. The table, the bracket and the preseason are joined in by
 * `getNbaData`, each from a cache of its own.
 */
type NbaFeed = {
  season: number;
  /** The season's games, untrimmed: the preseason is merged in before trimming. */
  games: Match[];
  teams: Team[];
  champion?: NbaChampion;
  tipOff?: string;
  /** The year whose bracket to read, or null when there cannot be one. */
  playoffYear: number | null;
};

async function fetchNbaFromApi(today: Date): Promise<NbaFeed> {
  const season = currentSeason(today);
  const { start, end } = gameWindow(today);
  const page = await gamesIn(start, end);

  if (page.length === 0) throw new Error("balldontlie returned no games");

  // Out of season the page holds two seasons, June's finals and October's
  // openers, and listing both put the new season's openers under the old
  // one's heading and table. Everything shown is one season's: from Oct 1 the
  // new one, until then the old one, which from mid-June is the finals alone.
  const own = page.filter((g) => g.season === season);
  const tipOff = tipOffFrom(own, season, start);
  const crowned = tipOff ? championFrom(page, season - 1) : undefined;

  const teams = new Map<string, Team>();
  for (const game of own) {
    for (const t of [game.home_team, game.visitor_team]) teams.set(t.abbreviation, teamFrom(t));
  }
  if (crowned) teams.set(crowned.team.abbreviation, teamFrom(crowned.team));

  return {
    season,
    games: await flagHighlights({ sport: "nba" }, own.map(matchFrom), teams, today.getTime()),
    teams: [...teams.values()],
    ...(crowned ? { champion: crowned.champion } : {}),
    ...(tipOff ? { tipOff } : {}),
    playoffYear: playoffYear(today, page, season),
  };
}

type NbaTable = { standings: NbaStanding[]; teams: Team[] };

/** The feed with its extras joined in, trimmed to what the view lists. */
function nbaDataFrom(feed: NbaFeed, table: NbaTable, bracket: NbaPlayoffs, preseason: NbaPreseason): NbaData {
  const games = recentAndNext([...feed.games, ...preseason.games]);
  const feedTeams = new Map<string, Team>(feed.teams.map((t) => [t.id, t]));
  for (const team of table.teams) if (!feedTeams.has(team.id)) feedTeams.set(team.id, team);
  const teams = [...feedTeams.values()];
  const known = new Map<string, Team>(preseason.teams.map((t) => [t.id, t]));
  for (const team of teams) known.set(team.id, team);
  const byTeam = new Map<string, Team>();
  for (const id of [...games.flatMap((g) => [g.homeTeamId, g.awayTeamId]), feed.champion?.teamId]) {
    const team = id ? known.get(id) : undefined;
    if (team && !byTeam.has(team.id)) byTeam.set(team.id, team);
  }
  for (const team of [...teams.filter((t) => table.standings.some((s) => s.teamId === t.id)), ...bracket.teams]) {
    if (!byTeam.has(team.id)) byTeam.set(team.id, team);
  }

  return {
    season: seasonLabel(feed.season),
    teams: [...byTeam.values()],
    games,
    standings: table.standings,
    playoffs: bracket.rounds,
    ...(feed.champion ? { champion: feed.champion } : {}),
    ...(feed.tipOff ? { tipOff: feed.tipOff } : {}),
  };
}

const NO_PLAYOFFS: NbaPlayoffs = { rounds: [], teams: [] };
const NO_TABLE: NbaTable = { standings: [], teams: [] };

/**
 * The table, keyed by its season. Caught inside the games' feed, one failed
 * ESPN call was cached as an empty table for five minutes; here a failed
 * refresh keeps the last good one, and with none the table drops away.
 */
const getNbaStandings = cachedFeed(
  "ESPN NBA standings",
  async (season: number): Promise<NbaTable> => standingsFrom(await fetchStandings(season)),
  (): NbaTable => NO_TABLE,
  ["nba-standings"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:nba"] }
);

/**
 * The bracket in a cache entry of its own, keyed by its year. Caught inside
 * the games' feed, one failed ESPN call was cached as `[]` for five minutes,
 * and the view read that as "no postseason yet" and locked the tab in the
 * middle of the playoffs. Here a failed refresh keeps the last good bracket.
 */
const getNbaPlayoffs = cachedFeed(
  "ESPN NBA playoffs",
  async (year: number): Promise<NbaPlayoffs> => playoffsFrom(await fetchPlayoffs(year)),
  (): NbaPlayoffs => NO_PLAYOFFS,
  ["nba-playoffs"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:nba"] }
);

/**
 * The preseason, keyed by its season alone so a failed refresh keeps the last
 * good answer from one day to the next; each refresh reads through tomorrow.
 */
const getNbaPreseason = cachedFeed(
  "ESPN NBA preseason",
  async (season: number): Promise<NbaPreseason> =>
    preseasonFrom(await fetchPreseason(season, shift(new Date(), 1))),
  (): NbaPreseason => NO_PRESEASON,
  ["nba-preseason"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:nba"] }
);

/**
 * The channels, keyed by the day they start from, so each day reads its own
 * week. Without them the games are listed all the same.
 */
const getNbaChannels = cachedFeed(
  "ESPN NBA channels",
  async (from: string): Promise<NbaChannels[]> => channelsFrom(await fetchChannels(from)),
  (): NbaChannels[] => [],
  ["nba-channels"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:nba"] }
);

const getNbaFeed = cachedFeed(
  "balldontlie NBA",
  () => fetchNbaFromApi(new Date()),
  (): NbaFeed | null => null,
  ["nba-feed"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:nba"] }
);

// ---------- NBA Cup ----------

type CupStage = "group" | "quarter-final" | "semi-final" | "final";

/** One NBA Cup game as ESPN's scores bar lists it; a knockout slot is TBD until drawn. */
type CupGame = {
  id: string;
  stage: CupStage;
  startsAt: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number | null;
  awayScore: number | null;
  played: boolean;
};

type NbaCupFeed = { games: CupGame[]; teams: Team[] };

/** The note on each Cup game: "NBA Cup - Group Play", "NBA Cup - Quarterfinals", "NBA Cup Championship". */
function cupStage(note: string | undefined): CupStage | null {
  if (!note || !/^NBA Cup\b/i.test(note)) return null;
  if (/group/i.test(note)) return "group";
  if (/quarter/i.test(note)) return "quarter-final";
  if (/semi/i.test(note)) return "semi-final";
  if (/championship|final/i.test(note)) return "final";
  return null;
}

/** What a Cup game says in the match list, over the night's other games. */
const CUP_STAGE_LABEL: Record<CupStage, string> = {
  group: "NBA Cup · Group play",
  "quarter-final": "NBA Cup · Quarterfinal",
  "semi-final": "NBA Cup · Semifinal",
  final: "NBA Cup · Final",
};

const CUP_ROUNDS: ReadonlyArray<{ id: BracketRoundId; stage: CupStage; label: string; size: number }> = [
  { id: "quarter-final", stage: "quarter-final", label: "Quarterfinals", size: 4 },
  { id: "semi-final", stage: "semi-final", label: "Semifinals", size: 2 },
  { id: "final", stage: "final", label: "Championship", size: 1 },
];

/**
 * The Cup's span: the group nights start in November and the final is played
 * by mid-December. The tab stays to the end of the year with its champion.
 */
function cupWindow(season: number): { from: string; to: string; showUntil: string } {
  return { from: `${season}-11-01`, to: `${season}-12-21`, showUntil: `${season}-12-31` };
}

function inCupWindow(today: Date, season: number): boolean {
  const day = iso(today);
  const { from, showUntil } = cupWindow(season);
  return day >= from && day <= showUntil;
}

/**
 * Every Cup game of the season, a week a request: a request answers ~200 games
 * at most and November alone has more. All weeks or none — a group read with a
 * week missing would be cached with the wrong table.
 */
async function fetchCup(season: number): Promise<EspnHeaderEvent[]> {
  const { from, to } = cupWindow(season);
  const weeks = await Promise.all(weekChunks(from, to).map((w) => fetchNbaHeader(w.from, w.to)));
  return weeks.flat();
}

function cupFeedFrom(events: EspnHeaderEvent[]): NbaCupFeed {
  const games: CupGame[] = [];
  const teams = new Map<string, Team>();
  for (const event of events) {
    const stage = cupStage(headerNote(event));
    if (!stage || !event.date) continue;
    const home = event.competitors?.find((c) => c.homeAway === "home");
    const away = event.competitors?.find((c) => c.homeAway === "away");
    for (const c of [home, away]) {
      const code = playoffTeamId(c);
      if (code && !teams.has(code)) teams.set(code, headerTeam(c, code));
    }
    const status = event.fullStatus?.type;
    if (status?.name === "STATUS_CANCELED") continue;
    games.push({
      id: event.id ?? `${stage}-${event.date}-${games.length}`,
      stage,
      startsAt: event.date,
      homeTeamId: playoffTeamId(home),
      awayTeamId: playoffTeamId(away),
      homeScore: headerScore(home),
      awayScore: headerScore(away),
      played: status?.state === "post",
    });
  }
  if (games.length === 0) throw new Error("espn scoreboard: no NBA Cup games");
  games.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { games, teams: [...teams.values()] };
}

/** The groups as sets of teams: whoever meets on a group night shares a group. */
function cupGroupsOf(games: CupGame[]): string[][] {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const up = parent.get(id) ?? id;
    if (up === id) return id;
    const root = find(up);
    parent.set(id, root);
    return root;
  };
  for (const g of games) {
    if (g.stage !== "group" || !g.homeTeamId || !g.awayTeamId) continue;
    for (const id of [g.homeTeamId, g.awayTeamId]) if (!parent.has(id)) parent.set(id, id);
    parent.set(find(g.homeTeamId), find(g.awayTeamId));
  }
  const groups = new Map<string, string[]>();
  for (const id of parent.keys()) {
    const root = find(id);
    groups.set(root, [...(groups.get(root) ?? []), id]);
  }
  return [...groups.values()].map((ids) => ids.sort());
}

/** Share of games won, nothing played reading as none won. */
function winShare(r: { won: number; lost: number }): number {
  return r.won + r.lost === 0 ? 0 : r.won / (r.won + r.lost);
}

/**
 * A group's table, best first: by record (the share won, as teams level on
 * nights can be a game apart mid-group), then — for two level — the game
 * between them, then point difference, then points scored, as the NBA breaks
 * a tie in its groups.
 */
function cupGroupRows(teamIds: string[], games: CupGame[]): NbaCupGroupRow[] {
  const line = new Map(teamIds.map((id) => [id, { teamId: id, won: 0, lost: 0, pointDiff: 0, scored: 0 }]));
  const beat = new Set<string>();
  for (const g of games) {
    if (g.stage !== "group" || !g.played || !g.homeTeamId || !g.awayTeamId) continue;
    const home = line.get(g.homeTeamId);
    const away = line.get(g.awayTeamId);
    if (!home || !away || g.homeScore === null || g.awayScore === null) continue;
    const homeWon = g.homeScore > g.awayScore;
    (homeWon ? home : away).won++;
    (homeWon ? away : home).lost++;
    home.pointDiff += g.homeScore - g.awayScore;
    away.pointDiff += g.awayScore - g.homeScore;
    home.scored += g.homeScore;
    away.scored += g.awayScore;
    beat.add(homeWon ? `${g.homeTeamId}>${g.awayTeamId}` : `${g.awayTeamId}>${g.homeTeamId}`);
  }
  const rows = [...line.values()];
  const level = (row: { won: number; lost: number }): number =>
    rows.filter((r) => winShare(r) === winShare(row)).length;
  rows.sort((a, b) => {
    if (winShare(a) !== winShare(b)) return winShare(b) - winShare(a);
    if (level(a) === 2) {
      if (beat.has(`${a.teamId}>${b.teamId}`)) return -1;
      if (beat.has(`${b.teamId}>${a.teamId}`)) return 1;
    }
    return b.pointDiff - a.pointDiff || b.scored - a.scored || a.teamId.localeCompare(b.teamId);
  });
  return rows.map(({ teamId, won, lost, pointDiff }) => ({ teamId, won, lost, pointDiff }));
}

/** A knockout tie's slot id, kept while its teams fill in. */
function cupTieId(round: number, k: number): string {
  const { id, size } = CUP_ROUNDS[round];
  if (size === 1) return `nba-cup-${id}`;
  const half = size / 2;
  return `nba-cup-${id}-${k < half ? "east" : "west"}-${k % half}`;
}

function cupTie(id: string, game: CupGame | undefined): BracketMatch {
  if (!game) return { id, homeTeamId: null, awayTeamId: null };
  const decided = game.played && game.homeScore !== null && game.awayScore !== null;
  const winner = decided
    ? (game.homeScore! > game.awayScore! ? game.homeTeamId : game.awayTeamId)
    : null;
  return {
    id,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    homeScore: game.played ? game.homeScore : null,
    awayScore: game.played ? game.awayScore : null,
    winnerTeamId: winner,
    date: game.startsAt,
    bestOf: 1,
  };
}

/**
 * The knockout, East half then West, each tie in the slot of the conference
 * its teams play in (`conferenceOf`), and the semifinals placed by the
 * quarterfinals their teams came out of. Undrawn ties stay TBD.
 */
function cupKnockout(games: CupGame[], conferenceOf: (id: string) => NbaConference | undefined): BracketRound[] {
  const rounds: BracketRound[] = [];
  let previous: BracketMatch[] = [];
  CUP_ROUNDS.forEach((round, r) => {
    const own = games.filter((g) => g.stage === round.stage);
    const slots: Array<CupGame | undefined> = Array.from({ length: round.size }, () => undefined);
    const drawn = own.filter((g) => g.homeTeamId || g.awayTeamId);
    for (const game of drawn) {
      const teams = [game.homeTeamId, game.awayTeamId].filter((t): t is string => t !== null);
      let k: number | undefined;
      if (round.size === 1) k = 0;
      else if (r > 0) {
        k = slots.findIndex(
          (slot, i) =>
            !slot &&
            [previous[2 * i], previous[2 * i + 1]].some((p) => teams.some((t) => t === p?.homeTeamId || t === p?.awayTeamId))
        );
        if (k < 0) k = undefined;
      }
      if (k === undefined) {
        const conference = teams.map(conferenceOf).find(Boolean);
        const start = conference === "west" ? round.size / 2 : 0;
        const found = Array.from({ length: round.size / 2 }, (_, i) => start + i).find((i) => !slots[i]);
        k = found;
      }
      if (k !== undefined) slots[k] = game;
    }
    const matches = slots.map((game, k) => cupTie(cupTieId(r, k), game));
    rounds.push({ id: round.id, label: round.label, matches });
    previous = matches;
  });
  return rounds;
}

/**
 * The Cup as the view shows it: the groups (each with its conference, taken
 * from the table, and who goes through as things stand) and the knockout.
 * Null when there are no groups to show.
 */
function cupFrom(feed: NbaCupFeed, standings: NbaStanding[]): NbaCup | null {
  const conferences = new Map(standings.map((s) => [s.teamId, s.conference]));
  const conferenceOf = (id: string): NbaConference | undefined => conferences.get(id);
  const groups: NbaCupGroup[] = [];
  for (const teamIds of cupGroupsOf(feed.games)) {
    const conference = teamIds.map(conferenceOf).find(Boolean);
    if (!conference) continue;
    groups.push({ id: `${conference}-${teamIds[0]}`, conference, rows: cupGroupRows(teamIds, feed.games) });
  }
  if (groups.length === 0) return null;

  for (const conference of ["east", "west"] as const) {
    const own = groups.filter((g) => g.conference === conference);
    for (const g of own) if (g.rows[0]) g.rows[0].advancing = "winner";
    const runnersUp = own
      .map((g) => g.rows[1])
      .filter((r): r is NbaCupGroupRow => r !== undefined)
      .sort((a, b) => winShare(b) - winShare(a) || b.pointDiff - a.pointDiff);
    if (runnersUp[0]) runnersUp[0].advancing = "wildcard";
  }
  // East first, then by their first team alphabetically: an order that holds from one night to the next.
  groups.sort(
    (a, b) =>
      (a.conference === b.conference ? 0 : a.conference === "east" ? -1 : 1) ||
      a.id.localeCompare(b.id)
  );

  // An undrawn tie is listed at midnight Eastern, its time still to come: its
  // day is the one in New York, not the reader's evening before.
  const knockoutDates = CUP_ROUNDS.flatMap((round) => {
    const days = feed.games
      .filter((g) => g.stage === round.stage)
      .map((g) => isoDay(calendarDayInTimeZone(new Date(g.startsAt), "America/New_York")))
      .sort();
    return days.length > 0 ? [{ label: round.label, from: days[0], to: days[days.length - 1] }] : [];
  });
  const groupNights = new Set(
    // By the US night, as the knockout dates are: a 7:30pm ET tip is the next UTC day.
    feed.games
      .filter((g) => g.stage === "group" && !g.played)
      .map((g) => isoDay(calendarDayInTimeZone(new Date(g.startsAt), "America/New_York")))
  );
  return {
    groups,
    knockout: cupKnockout(feed.games, conferenceOf),
    knockoutDates,
    groupNightsLeft: groupNights.size,
  };
}

/** Each listed game that is a Cup game, labelled so: the same sides within a day and a half. */
function withCupLabels(games: Match[], cup: NbaCupFeed | null): Match[] {
  if (!cup) return games;
  return games.map((game) => {
    if (game.stageLabel) return game;
    const at = Date.parse(game.kickoff);
    const hit = cup.games.find(
      (c) =>
        c.homeTeamId === game.homeTeamId &&
        c.awayTeamId === game.awayTeamId &&
        Math.abs(Date.parse(c.startsAt) - at) <= CHANNEL_MATCH_MS
    );
    return hit ? { ...game, stageLabel: CUP_STAGE_LABEL[hit.stage] } : game;
  });
}

/**
 * The Cup's games, keyed by season, a quarter of an hour: eight weeks of the
 * scores bar is eight requests, and the groups change on a Cup night only.
 */
const getNbaCupFeed = cachedFeed(
  "ESPN NBA Cup",
  async (season: number): Promise<NbaCupFeed | null> => cupFeedFrom(await fetchCup(season)),
  (): NbaCupFeed | null => null,
  ["nba-cup"],
  { revalidate: 900, tags: ["sports:nba"] }
);

/**
 * The NBA Cup of the season shown, from November to the end of December;
 * null the rest of the year or without ESPN. The table names each group's
 * conference, so it takes the standings `getNbaData` read.
 */
export async function getNbaCup(standings: NbaStanding[], today: Date = new Date()): Promise<NbaCup | null> {
  const season = currentSeason(today);
  if (!inCupWindow(today, season)) return null;
  const feed = await getNbaCupFeed(season);
  return feed ? cupFrom(feed, standings) : null;
}

/**
 * Live NBA games, falling back to the mock fixture when there is no last good
 * answer to serve.
 *
 * The table, the bracket and the preseason are read out here, never inside the feed's
 * cached function: Next bypasses the read of an `unstable_cache` nested in
 * another, so their own entries would never serve and a failed call would be
 * stored with the games, empty, for five minutes. The preseason costs a
 * request only between Oct 1 and the opener. Side by side, so two slow
 * answers cost one timeout, not two.
 */
export async function getNbaData(): Promise<NbaData> {
  const feed = await getNbaFeed();
  if (!feed) return NBA_DATA;
  const today = new Date();
  const from = iso(shift(today, -CHANNEL_DAYS.behind));
  // Only while a game to come is close enough to have its channels named:
  // all summer the next one is months away.
  const soon = feed.games.some(
    (g) => g.status !== "ft" && Date.parse(g.kickoff) - today.getTime() < CHANNEL_DAYS.ahead * DAY_MS
  );
  const [table, bracket, preseason, channels, cup] = await Promise.all([
    getNbaStandings(feed.season),
    feed.playoffYear === null ? Promise.resolve(NO_PLAYOFFS) : getNbaPlayoffs(feed.playoffYear),
    feed.tipOff ? getNbaPreseason(feed.season) : Promise.resolve(NO_PRESEASON),
    soon ? getNbaChannels(from) : Promise.resolve([]),
    inCupWindow(today, feed.season) ? getNbaCupFeed(feed.season) : Promise.resolve(null),
  ]);
  const data = nbaDataFrom(feed, table, bracket, preseason);
  return { ...data, games: withCupLabels(withChannels(data.games, channels), cup) };
}

/** Pure helpers, exported for their tests — nothing here touches the network. */
export const __testing = {
  fetchBdl,
  noteBudget,
  budget,
  currentSeason,
  seasonLabel,
  recentAndNext,
  statusFrom,
  matchFrom,
  gameWindow,
  standingsFrom,
  teamFrom,
  logoFor,
  playoffYear,
  playoffsFrom,
  tipOffFrom,
  championFrom,
  preseasonFrom,
  channelsFrom,
  withChannels,
  cupFeedFrom,
  cupFrom,
  withCupLabels,
};
