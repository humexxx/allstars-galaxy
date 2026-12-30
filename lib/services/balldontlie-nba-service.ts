import "server-only";

import { NBA_DATA } from "@/lib/data/sports/nba";
import { headerBroadcasts } from "@/lib/sports/espn-broadcasts";
import type {
  Match,
  MatchStatus,
  NbaChampion,
  NbaConference,
  NbaData,
  NbaStanding,
  Team,
} from "@/types/sports";
import { headerScore, headerStatus, shiftDay } from "./espn-scoreboard";
import { fetchEspnJson, standingStatOrType, type EspnStandingEntry, type EspnStandings } from "./espn-site";
import { flagHighlights } from "./espn-highlights-service";
import { getNbaCupFeed, inCupWindow, withCupLabels } from "./nba-cup-service";
import { playoffsFrom, WINS_TO_ADVANCE, type NbaPlayoffs } from "./nba-playoffs";
import {
  CHANNEL_MATCH_MS,
  currentSeason,
  ESPN_TO_BDL,
  fetchNbaHeader,
  headerTeam,
  iso,
  logoFor,
  playoffTeamId,
  shift,
  TEAM_COLORS,
  type EspnHeaderEvent,
} from "./nba-teams";
import { cachedFeed, upstreamSignal } from "./upstream";

const BASE_URL = "https://api.balldontlie.io/v1";
const ESPN_STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings";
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

function seasonLabel(season: number): string {
  return `${season}–${String((season + 1) % 100).padStart(2, "0")}`;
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

const NO_STAT = { value: 0, display: "" };

function espnStat(entry: EspnStandingEntry, key: string): { value: number; display: string } {
  return standingStatOrType(entry, key) ?? NO_STAT;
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

const PRESEASON = "1";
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
    const status = headerStatus(event.fullStatus);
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
  seasonLabel,
  recentAndNext,
  statusFrom,
  matchFrom,
  gameWindow,
  standingsFrom,
  teamFrom,
  playoffYear,
  tipOffFrom,
  championFrom,
  preseasonFrom,
  channelsFrom,
  withChannels,
};
