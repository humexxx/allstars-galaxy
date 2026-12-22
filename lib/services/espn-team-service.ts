import "server-only";

import { espnImage } from "@/lib/sports/espn-images";
import type { TeamDetailsData } from "@/schemas/sports";
import type {
  Match,
  MatchStatus,
  Team,
  TeamDetails,
  TeamPlayer,
  TeamRosterGroup,
  TeamSheetFootballLeague,
  TeamSheetSport,
} from "@/types/sports";

import { BDL_TO_ESPN, ESPN_TO_BDL } from "./balldontlie-nba-service";
import { finalStatus, getEspnFootballLeague, isEspnFootballLeague, liveClock } from "./espn-football-service";
import { CODE_ALIASES as NHL_CODE_ALIASES } from "./espn-nhl-service";
import { headerStatus, type HeaderStatus } from "./espn-scoreboard";
import { fetchEspnJson } from "./espn-site";
import { cachedFeed } from "./upstream";

/**
 * A team's roster and its games in every competition, from ESPN's key-less
 * site API: what the sports hub's team sheet shows. Never football-data: its
 * ten calls a minute are the league pages'.
 */

const SITE = "https://site.api.espn.com/apis/site/v2/sports";

type UsSport = Exclude<TeamSheetSport, "football">;

const US_PATH: Record<UsSport, string> = {
  nba: "basketball/nba",
  nfl: "football/nfl",
  mlb: "baseball/mlb",
  nhl: "hockey/nhl",
};

const US_LABEL: Record<UsSport, string> = { nba: "NBA", nfl: "NFL", mlb: "MLB", nhl: "NHL" };

const SOCCER_SLUG: Record<TeamSheetFootballLeague, string> = {
  "uefa-champions-league": "uefa.champions",
  "la-liga": "esp.1",
  "premier-league": "eng.1",
  "serie-a": "ita.1",
  "ligue-1": "fra.1",
  bundesliga: "ger.1",
  mls: "usa.1",
  "costa-rica": "crc.1",
  "concacaf-champions-cup": "concacaf.champions",
  "concacaf-central-american-cup": "concacaf.central.american.cup",
};

const ROSTER_SECONDS = 6 * 3600;
const SCHEDULE_SECONDS = 300;
const TEAMS_SECONDS = 86_400;
/** Results and fixtures each: a season of an NBA team is 82 games, more than a sheet reads. */
const GAMES_EACH_WAY = 15;

// ---------- Reading unknown JSON ----------

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rec(value: unknown): Json {
  return isRecord(value) ? value : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function count(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** An https image, through ESPN's resizer where it is one of ESPN's. */
function image(value: unknown, size?: number): string | null {
  const href = text(value);
  return href && href.startsWith("https://") ? (espnImage(href, size) ?? null) : null;
}

// ---------- Rosters ----------

const US_GROUP_LABELS: Record<string, string> = {
  offense: "Offense",
  defense: "Defense",
  specialteam: "Special teams",
  injuredreserveorout: "Injured reserve",
  suspended: "Suspended",
  practicesquad: "Practice squad",
};

const SOCCER_GROUPS: ReadonlyArray<{ position: string; label: string }> = [
  { position: "goalkeeper", label: "Goalkeepers" },
  { position: "defender", label: "Defenders" },
  { position: "midfielder", label: "Midfielders" },
  { position: "forward", label: "Forwards" },
];

function playerFrom(raw: unknown): TeamPlayer | null {
  const a = rec(raw);
  const id = text(a.id);
  const name = text(a.fullName) ?? text(a.displayName);
  if (!id || !name) return null;
  const position = rec(a.position);
  return {
    id,
    name,
    jersey: text(a.jersey),
    position: text(position.abbreviation) ?? text(position.name),
    age: count(a.age),
    country: text(a.citizenship) ?? text(rec(a.birthPlace).country),
    photo: image(rec(a.headshot).href),
  };
}

function players(items: unknown): TeamPlayer[] {
  return list(items)
    .map(playerFrom)
    .filter((p): p is TeamPlayer => p !== null);
}

function groupLabel(raw: string): string {
  return US_GROUP_LABELS[raw.toLowerCase()] ?? raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * ESPN's roster: the NFL, MLB and the NHL group it by position
 * (`athletes[].items[]`), the NBA and football list it flat. Football's flat
 * list is grouped here, keepers first; an empty group is left out.
 */
export function rosterFrom(json: unknown, soccer: boolean): TeamRosterGroup[] {
  const athletes = list(rec(json).athletes);
  const grouped = athletes.some((a) => Array.isArray(rec(a).items));
  if (grouped) {
    return athletes
      .map((g): TeamRosterGroup => ({ label: groupLabel(text(rec(g).position) ?? "Players"), players: players(rec(g).items) }))
      .filter((g) => g.players.length > 0);
  }
  const all = athletes.map((a) => ({ raw: a, player: playerFrom(a) }));
  if (!soccer) {
    const flat = all.flatMap(({ player }) => (player ? [player] : []));
    return flat.length > 0 ? [{ label: "Players", players: flat }] : [];
  }
  const sections = new Map<string, TeamPlayer[]>();
  for (const { raw, player } of all) {
    if (!player) continue;
    const position = (text(rec(rec(raw).position).name) ?? "").toLowerCase();
    const label = SOCCER_GROUPS.find((g) => g.position === position)?.label ?? "Others";
    sections.set(label, [...(sections.get(label) ?? []), player]);
  }
  return [...SOCCER_GROUPS.map((g) => g.label), "Others"]
    .map((label) => ({ label, players: sections.get(label) ?? [] }))
    .filter((g) => g.players.length > 0);
}

// ---------- Schedules ----------

/** How a game's two sides are named in the app: the sheet's own team by the id it was opened with. */
type IdOf = (team: Json) => string | null;

function usIdOf(sport: UsSport): IdOf {
  return (team) => {
    const code = text(team.abbreviation)?.toUpperCase();
    if (!code || code === "TBD") return null;
    if (sport === "nba") return ESPN_TO_BDL[code] ?? code;
    if (sport === "nhl") return (NHL_CODE_ALIASES[code] ?? code).toLowerCase();
    return code.toLowerCase();
  };
}

function soccerIdOf(espnId: string, teamId: string): IdOf {
  return (team) => {
    const id = text(team.id);
    if (!id) return null;
    return id === espnId ? teamId : `espn-${id}`;
  };
}

function teamOf(raw: Json, id: string): Team {
  const code = text(raw.abbreviation) ?? id.toUpperCase();
  const name = text(raw.displayName) ?? code;
  const logo = list(raw.logos).map((l) => rec(l).href)[0] ?? raw.logo;
  const color = text(raw.color);
  return {
    id,
    name,
    shortName: text(raw.shortDisplayName) ?? name,
    code,
    logoUrl: image(logo, 48) ?? undefined,
    primaryColor: color ? `#${color.replace(/^#/, "")}` : undefined,
  };
}

function score(raw: unknown): number | null {
  return isRecord(raw) ? count(raw.value ?? raw.displayValue) : count(raw);
}

/** The game's competition: football's league ("UEFA Champions League"), a US league's season part. */
function competitionOf(event: Json, sport: UsSport | null): string | null {
  if (!sport) {
    const league = rec(event.league);
    return text(league.abbreviation) ?? text(league.shortName) ?? text(league.name);
  }
  const season = rec(event.seasonType);
  const part = count(season.type) ?? count(season.id);
  const name = text(season.name);
  return part === 2 || !name ? US_LABEL[sport] : `${US_LABEL[sport]} ${name}`;
}

type Parsed = { matches: Match[]; teams: Team[] };

/** One game of a team's schedule, or null for one with a side nobody has won yet. */
export function scheduleMatch(raw: unknown, idOf: IdOf, sport: UsSport | null): { match: Match; teams: Team[] } | null {
  const event = rec(raw);
  const id = text(event.id);
  const competition = rec(list(event.competitions)[0]);
  const kickoff = text(competition.date) ?? text(event.date);
  if (!id || !kickoff || Number.isNaN(Date.parse(kickoff))) return null;
  const sides = list(competition.competitors).map(rec);
  const home = sides.find((s) => s.homeAway === "home");
  const away = sides.find((s) => s.homeAway === "away");
  if (!home || !away) return null;
  const homeId = idOf(rec(home.team));
  const awayId = idOf(rec(away.team));
  if (!homeId || !awayId) return null;

  const status: HeaderStatus = rec(competition.status) as HeaderStatus;
  let state: MatchStatus = headerStatus(status);
  if (state === "ft" && !sport) state = finalStatus(status);
  const played = state !== "scheduled" && state !== "postponed" && state !== "cancelled";
  // A team's schedule keeps the shootout inside the score; the scoreboard keeps it on the side.
  const homeShootout = count(rec(home.score).shootoutScore ?? home.shootoutScore);
  const awayShootout = count(rec(away.score).shootoutScore ?? away.shootoutScore);
  const short = text(status.type?.shortDetail);
  const spoken = text(status.type?.detail) ?? short;

  const label = competitionOf(event, sport);
  // "NBA Cup - Group Play", "NHL Winter Classic"; not the NFL's "Flex Game: 1/2 or 1/3", a slot still to be set.
  const headline = sport ? text(rec(list(competition.notes)[0]).headline) : null;
  const note = headline && !/^flex/i.test(headline) ? headline : null;
  const match: Match = {
    id,
    homeTeamId: homeId,
    awayTeamId: awayId,
    homeScore: played ? score(home.score) : null,
    awayScore: played ? score(away.score) : null,
    kickoff: new Date(kickoff).toISOString(),
    status: state,
    ...(label ? { stageLabel: note ? `${label} · ${note}` : label } : {}),
    ...(state === "pen" && homeShootout !== null && awayShootout !== null
      ? { penalties: { home: homeShootout, away: awayShootout } }
      : {}),
    ...(state === "live" && !sport ? liveClock(status) : {}),
    ...(sport && played && short && spoken ? { statusText: { short, spoken } } : {}),
  };
  return { match, teams: [teamOf(rec(home.team), homeId), teamOf(rec(away.team), awayId)] };
}

export function scheduleFrom(jsons: readonly unknown[], idOf: IdOf, sport: UsSport | null): Parsed {
  const matches = new Map<string, Match>();
  const teams = new Map<string, Team>();
  for (const json of jsons) {
    for (const raw of list(rec(json).events)) {
      const game = scheduleMatch(raw, idOf, sport);
      if (!game || matches.has(game.match.id)) continue;
      matches.set(game.match.id, game.match);
      for (const t of game.teams) if (!teams.has(t.id)) teams.set(t.id, t);
    }
  }
  return { matches: [...matches.values()], teams: [...teams.values()] };
}

const DONE = new Set<MatchStatus>(["ft", "aet", "pen", "postponed", "cancelled"]);

/** The latest results and the next fixtures, oldest first, and only the teams they name. */
export function trimmed({ matches, teams }: Parsed): Parsed {
  const byKickoff = [...matches].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const results = byKickoff.filter((m) => DONE.has(m.status)).slice(-GAMES_EACH_WAY);
  const upcoming = byKickoff.filter((m) => !DONE.has(m.status)).slice(0, GAMES_EACH_WAY);
  const kept = [...results, ...upcoming].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const named = new Set(kept.flatMap((m) => [m.homeTeamId, m.awayTeamId]));
  return { matches: kept, teams: teams.filter((t) => named.has(t.id)) };
}

// ---------- Matching a football-data club to ESPN's ----------

const NOISE = new Set(["fc", "cf", "ac", "afc", "sc", "ssc", "as", "rc", "cd", "ud", "sd", "ca", "club", "de", "the", "1", "sv", "vfb", "vfl", "tsg", "us", "ss"]);

const LETTERS: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", ł: "l", đ: "d", þ: "th", ı: "i" };

/** "Club Atlético de Madrid" → atletico, madrid: the words that name a club. */
export function clubWords(name: string | null | undefined): string[] {
  return (name ?? "")
    .toLowerCase()
    // Letters NFD does not split into a base and a mark: "Bodø" is ESPN's "Bodo".
    .replace(/[øæœßłđþı]/g, (c) => LETTERS[c] ?? c)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !NOISE.has(w));
}

export type EspnClub = { id: string; abbreviation: string | null; names: string[] };

export type ClubHints = { teamId: string; name?: string; shortName?: string; code?: string };

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length > 0 && a.length === b.length && a.every((w) => b.includes(w));
}

function within(a: readonly string[], b: readonly string[]): boolean {
  return a.length > 0 && a.every((w) => b.includes(w));
}

/**
 * The ESPN club a football-data one is, by name: the same words first
 * ("Real Madrid CF" and "Real Madrid"), then the code, then one name inside
 * the other ("FC Internazionale Milano" and "Internazionale"). Each test must
 * find exactly one club: "United" alone would be two.
 */
export function matchClub(clubs: readonly EspnClub[], hints: ClubHints): string | null {
  const ours = [hints.name, hints.shortName, hints.teamId.replace(/-/g, " ")].map(clubWords).filter((w) => w.length > 0);
  const theirs = clubs.map((c) => ({ id: c.id, abbreviation: c.abbreviation, words: c.names.map(clubWords) }));
  const code = hints.code?.toUpperCase();
  const tests: Array<(c: (typeof theirs)[number]) => boolean> = [
    (c) => ours.some((o) => c.words.some((w) => same(o, w))),
    (c) => !!code && c.abbreviation?.toUpperCase() === code,
    (c) => ours.some((o) => c.words.some((w) => within(o, w) || within(w, o))),
  ];
  for (const test of tests) {
    const found = theirs.filter(test);
    if (found.length === 1) return found[0].id;
  }
  return null;
}

export function clubsFrom(json: unknown): EspnClub[] {
  return list(rec(json).sports)
    .flatMap((s) => list(rec(s).leagues))
    .flatMap((l) => list(rec(l).teams))
    .map((t) => rec(rec(t).team))
    .flatMap((t): EspnClub[] => {
      const id = text(t.id);
      if (!id) return [];
      const names = [t.displayName, t.shortDisplayName, t.name, t.location].map(text).filter((n): n is string => !!n);
      return [{ id, abbreviation: text(t.abbreviation), names }];
    });
}

// ---------- Cached reads ----------

async function fetchUsRoster(sport: UsSport, teamId: string): Promise<TeamRosterGroup[] | null> {
  const json = await fetchEspnJson<unknown>(`espn ${sport} roster`, `${SITE}/${US_PATH[sport]}/teams/${usPathId(sport, teamId)}/roster`);
  return rosterFrom(json, false);
}

async function fetchUsSchedule(sport: UsSport, teamId: string): Promise<Parsed | null> {
  const base = `${SITE}/${US_PATH[sport]}/teams/${usPathId(sport, teamId)}/schedule`;
  // The postseason is a schedule of its own; empty, or refused, before it starts.
  const [season, post] = await Promise.all([
    fetchEspnJson<unknown>(`espn ${sport} schedule`, base),
    fetchEspnJson<unknown>(`espn ${sport} postseason`, `${base}?seasontype=3`).catch(() => null),
  ]);
  let parsed = scheduleFrom([season, post], usIdOf(sport), sport);
  // Between seasons ESPN already lists the next one, all still to play: the one just finished is
  // read too, so the sheet still has results (an MLB team's World Series in December).
  const year = Number(rec(rec(season).requestedSeason).year);
  if (!parsed.matches.some((m) => DONE.has(m.status)) && Number.isInteger(year)) {
    const last = `${base}?season=${year - 1}`;
    const [regular, playoffs] = await Promise.all([
      fetchEspnJson<unknown>(`espn ${sport} last season`, last).catch(() => null),
      fetchEspnJson<unknown>(`espn ${sport} last postseason`, `${last}&seasontype=3`).catch(() => null),
    ]);
    parsed = scheduleFrom([season, post, regular, playoffs], usIdOf(sport), sport);
  }
  return trimmed(parsed);
}

async function fetchSoccerRoster(slug: string, espnId: string): Promise<TeamRosterGroup[] | null> {
  const json = await fetchEspnJson<unknown>("espn football roster", `${SITE}/soccer/${slug}/teams/${espnId}/roster`);
  return rosterFrom(json, true);
}

/**
 * Every competition's games, from ESPN's `all`: results and fixtures are two
 * reads. A league played in a calendar year (MLS, Costa Rica) lists last
 * season's results by default once its new one is numbered, so those ask
 * for this year's, and last year's while this year's has none.
 */
async function fetchSoccerSchedule(espnId: string, teamId: string, calendarYear: number | null): Promise<Parsed | null> {
  const base = `${SITE}/soccer/all/teams/${espnId}/schedule`;
  const idOf = soccerIdOf(espnId, teamId);
  const results = async (year: number | null): Promise<unknown> =>
    fetchEspnJson<unknown>("espn football results", year ? `${base}?season=${year}` : base);
  const [played, fixtures] = await Promise.all([
    results(calendarYear),
    // Not caught: a failed read keeps the last good schedule in the cache rather than one without fixtures.
    fetchEspnJson<unknown>("espn football fixtures", `${base}?fixture=true`),
  ]);
  let parsed = scheduleFrom([played, fixtures], idOf, null);
  if (calendarYear && !parsed.matches.some((m) => DONE.has(m.status))) {
    const before = await results(calendarYear - 1).catch(() => null);
    parsed = scheduleFrom([played, fixtures, before], idOf, null);
  }
  return trimmed(parsed);
}

async function fetchSoccerClubs(slug: string): Promise<EspnClub[]> {
  return clubsFrom(await fetchEspnJson<unknown>("espn football teams", `${SITE}/soccer/${slug}/teams`));
}

const none = (): null => null;

const getUsRoster = cachedFeed("espn team roster", fetchUsRoster, none, ["espn:team-roster"], {
  revalidate: ROSTER_SECONDS,
  tags: ["sports:teams"],
});
const getUsSchedule = cachedFeed("espn team schedule", fetchUsSchedule, none, ["espn:team-schedule"], {
  revalidate: SCHEDULE_SECONDS,
  tags: ["sports:teams"],
});
const getSoccerRoster = cachedFeed("espn club roster", fetchSoccerRoster, none, ["espn:club-roster"], {
  revalidate: ROSTER_SECONDS,
  tags: ["sports:teams"],
});
const getSoccerSchedule = cachedFeed("espn club schedule", fetchSoccerSchedule, none, ["espn:club-schedule"], {
  revalidate: SCHEDULE_SECONDS,
  tags: ["sports:teams"],
});
const getSoccerClubs = cachedFeed("espn league clubs", fetchSoccerClubs, (): EspnClub[] => [], ["espn:league-clubs"], {
  revalidate: TEAMS_SECONDS,
  tags: ["sports:teams"],
});

/** The id ESPN files a US team's pages under: its own abbreviation, in lower case. */
function usPathId(sport: UsSport, teamId: string): string {
  const code = teamId.toUpperCase();
  if (sport === "nba") return (BDL_TO_ESPN[code] ?? code).toLowerCase();
  return encodeURIComponent(teamId.toLowerCase());
}

/** ESPN's number for a club: an ESPN league's own map, else found by name in ESPN's list of the league. */
async function espnClubId(league: TeamSheetFootballLeague, hints: ClubHints): Promise<string | null> {
  if (isEspnFootballLeague(league)) {
    const data = await getEspnFootballLeague(league);
    const known = data.providerTeamIds?.[hints.teamId];
    if (known && /^\d+$/.test(known)) return known;
  }
  return matchClub(await getSoccerClubs(SOCCER_SLUG[league]), hints);
}

/** What the caller named the team by: a football club's names, which the feeds may spell otherwise. */
function hinted(input: TeamDetailsData): Partial<Team> {
  if (input.sport !== "football") return {};
  return {
    ...(input.name ? { name: input.name } : {}),
    ...(input.shortName ? { shortName: input.shortName } : {}),
    ...(input.code ? { code: input.code } : {}),
  };
}

function fallbackTeam(input: TeamDetailsData): Team {
  const hints = hinted(input);
  const name = hints.name ?? input.teamId;
  return { id: input.teamId, name, shortName: hints.shortName ?? name, code: hints.code ?? input.teamId.toUpperCase() };
}

function details(input: TeamDetailsData, groups: TeamRosterGroup[] | null, schedule: Parsed | null): TeamDetails {
  if (!groups && !schedule) throw new Error(`no roster or schedule for ${input.teamId}`);
  const own = schedule?.teams.find((t) => t.id === input.teamId);
  return {
    team: own ? { ...own, ...hinted(input) } : fallbackTeam(input),
    groups: groups ?? [],
    matches: schedule?.matches ?? [],
    teams: schedule?.teams.filter((t) => t.id !== input.teamId) ?? [],
  };
}

/**
 * A team's players and its latest results and next fixtures in every
 * competition. Throws when neither loads; either alone is shown on its own.
 */
export async function getTeamDetails(input: TeamDetailsData, now: Date = new Date()): Promise<TeamDetails> {
  if (input.sport !== "football") {
    const [groups, schedule] = await Promise.all([
      getUsRoster(input.sport, input.teamId),
      getUsSchedule(input.sport, input.teamId),
    ]);
    return details(input, groups, schedule);
  }
  const espnId = await espnClubId(input.league, input);
  if (!espnId) return { team: fallbackTeam(input), groups: [], matches: [], teams: [], unresolved: true };
  const calendarYear = isEspnFootballLeague(input.league) ? now.getUTCFullYear() : null;
  const [groups, schedule] = await Promise.all([
    getSoccerRoster(SOCCER_SLUG[input.league], espnId),
    getSoccerSchedule(espnId, input.teamId, calendarYear),
  ]);
  return details(input, groups, schedule);
}
