import "server-only";

import { LOL_DATA } from "@/lib/data/sports/lol";
import {
  buildStageBracket,
  findChampion,
  isBracketStage,
  isPlayInStage,
  REGULAR_STAGE_SLUGS,
  type PlayoffSection,
  type ScheduledMatch,
} from "@/lib/sports/lol-bracket";
import {
  toMatchStatus,
  toTeam,
  type LolesportsEvent,
  type LolesportsStage,
  type LolesportsStandingsMatch,
} from "@/lib/sports/lol-parse";
import { buildSwissStage } from "@/lib/sports/lol-swiss";
import { orderMatchesForDisplay } from "@/lib/sports/match-order";
import type {
  FormResult,
  LolData,
  LolMatch,
  LolRegion,
  LolSplit,
  LolStanding,
  LolUpcoming,
  Team,
} from "@/types/sports";
import { cachedFeed, rateLimiter, upstreamSignal } from "./upstream";

// Lolesports' public-but-unofficial endpoint. The x-api-key value is the same
// one their own site (lolesports.com) ships in its frontend — it's a
// hard-coded constant, not user-specific.
const LOLESPORTS_BASE_URL = "https://esports-api.lolesports.com/persisted/gw";
const LOLESPORTS_API_KEY = "0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z";
const REVALIDATE_SECONDS = 300;

// A cold read is the leagues, ten leagues' tournaments, then a standings
// and a schedule call (or two) each: thirty-odd calls, queued, not burst.
const lolesportsSlot = rateLimiter(10, 1_000);

type TargetLeague = { slug: string; region: LolRegion; international?: boolean };

/**
 * The leagues the region picker offers. Worlds was not among them at all,
 * so October showed September's finals. Which one leads is `orderSplits`'
 * call; this order only breaks its ties.
 */
const TARGET_LEAGUES: TargetLeague[] = [
  { slug: "worlds", region: "worlds", international: true },
  { slug: "msi", region: "msi", international: true },
  { slug: "first_stand", region: "first-stand", international: true },
  // Not Riot's own, but in its feed and the summer's biggest event.
  { slug: "ewc_lol", region: "ewc", international: true },
  { slug: "lec", region: "lec" },
  { slug: "lcs", region: "lcs" },
  { slug: "lck", region: "lck" },
  { slug: "lpl", region: "lpl" },
  { slug: "lcp", region: "lcp" },
  { slug: "cblol-brazil", region: "cblol" },
];

/** How many pages of a league's schedule to read looking for its tournament. */
const SCHEDULE_PAGES = 3;

type LolesportsLeague = {
  id: string;
  slug: string;
  name: string;
  region: string;
  image?: string;
};

type LolesportsTournament = {
  id: string;
  slug: string;
  startDate: string;
  endDate: string;
};

/** A league's tournament on now (or last played), its season so far, and the next one it lists. */
type LeagueTournaments = {
  current: LolesportsTournament | null;
  /** The season's tournaments that have started, first first; the current one among them. */
  season: LolesportsTournament[];
  next: LolesportsTournament | null;
};

/** The tournaments of `current`'s year that have started, in order. */
function seasonSoFar(
  tournaments: LolesportsTournament[],
  current: LolesportsTournament | null,
  today = todayIso(),
): LolesportsTournament[] {
  if (!current) return [];
  const year = current.startDate.slice(0, 4);
  return tournaments
    .filter((t) => t.startDate.slice(0, 4) === year && t.startDate <= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

type LolesportsStandingsEntry = { stages: LolesportsStage[] };

type LolesportsSchedulePage = {
  pages?: { older?: string | null; newer?: string | null };
  events: LolesportsEvent[];
};

/**
 * `signal` is the read's, not the call's: one ceiling for the whole read.
 * `notFound`, when given, is the answer to a 404, which is how Lolesports
 * says a tournament has no standings yet; every other failure throws.
 */
async function fetchLolesports<T>(path: string, signal: AbortSignal, notFound?: T): Promise<T> {
  const url = `${LOLESPORTS_BASE_URL}${path}${path.includes("?") ? "&" : "?"}hl=en-US`;
  await lolesportsSlot();
  const res = await fetch(url, {
    signal,
    headers: { "x-api-key": LOLESPORTS_API_KEY },
    next: { revalidate: REVALIDATE_SECONDS },
  });
  if (res.status === 404 && notFound !== undefined) return notFound;
  if (!res.ok) {
    throw new Error(`Lolesports ${res.status} on ${path}`);
  }
  return (await res.json()) as T;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Pick the tournament that's currently happening; if none, the most recently
 * ended one. Never pick a future tournament — those exist in the API (e.g.
 * Summer Split scheduled for July) but have no real data yet.
 */
function pickActiveTournament(
  tournaments: LolesportsTournament[],
  today = todayIso(),
): LolesportsTournament | null {
  if (tournaments.length === 0) return null;
  const active = tournaments.find(
    (t) => t.startDate <= today && today <= t.endDate,
  );
  if (active) return active;
  const past = tournaments
    .filter((t) => t.endDate < today)
    .sort(
      (a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime(),
    );
  return past[0] ?? null;
}

/** The soonest tournament that has not started yet. */
function pickNextTournament(
  tournaments: LolesportsTournament[],
  today = todayIso(),
): LolesportsTournament | null {
  return (
    tournaments
      .filter((t) => t.startDate > today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null
  );
}

function deriveFormFromMatches(
  matches: LolMatch[],
  teamId: string,
): FormResult[] {
  const completed = matches.filter(
    (m) =>
      // A series still being played has no result yet: by its current score
      // the chip would flip mid-series.
      m.status === "ft" &&
      (m.homeTeamId === teamId || m.awayTeamId === teamId) &&
      m.homeScore !== null &&
      m.awayScore !== null,
  );
  const sorted = completed.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
  return sorted.slice(0, 5).map((m): FormResult => {
    const isHome = m.homeTeamId === teamId;
    const teamScore = isHome ? m.homeScore : m.awayScore;
    const oppScore = isHome ? m.awayScore : m.homeScore;
    if (teamScore === null || oppScore === null) return "-";
    if (teamScore > oppScore) return "W";
    if (teamScore < oppScore) return "L";
    return "D";
  });
}

/**
 * Whether an international event is still the one to show: from its start
 * until the first regional tournament that starts after its final is under
 * way. Nothing else is played in between, and a fixed three weeks of grace
 * had December falling back to LEC's September final. With no regional
 * tournament listed after it yet, it stays.
 *
 * `regionalStarts` are the start days of the regional tournaments on now or
 * last played: one that started after the final has begun by definition.
 */
function isCurrentEvent(
  tournament: LolesportsTournament | null,
  regionalStarts: string[],
  today = todayIso(),
): tournament is LolesportsTournament {
  if (!tournament || tournament.startDate > today) return false;
  return !regionalStarts.some((start) => start > tournament.endDate && start <= today);
}

async function getLeagueTournaments(
  leagueId: string,
  today: string,
  signal: AbortSignal,
): Promise<LeagueTournaments> {
  const data = await fetchLolesports<{
    data: { leagues: Array<{ tournaments: LolesportsTournament[] }> };
  }>(`/getTournamentsForLeague?leagueId=${leagueId}`, signal);
  const tournaments = data.data.leagues[0]?.tournaments ?? [];
  const current = pickActiveTournament(tournaments, today);
  return {
    current,
    season: seasonSoFar(tournaments, current, today),
    next: pickNextTournament(tournaments, today),
  };
}

async function getStandingsAndPlayoffs(tournamentId: string, signal: AbortSignal): Promise<{
  teams: Team[];
  standings: LolStanding[];
  playoffSections: PlayoffSection[];
  playInSections: PlayoffSection[];
  swissMatches: LolesportsStandingsMatch[];
}> {
  const data = await fetchLolesports<{
    data: { standings: LolesportsStandingsEntry[] };
  }>(`/getStandings?tournamentId=${tournamentId}`, signal, { data: { standings: [] } });

  const teamsMap = new Map<string, Team>();
  const rows: LolStanding[] = [];
  const playoffSections: PlayoffSection[] = [];
  const playInSections: PlayoffSection[] = [];
  const swissMatches: LolesportsStandingsMatch[] = [];
  const addTeams = (matches: LolesportsStandingsMatch[]): void => {
    for (const match of matches) {
      for (const team of match.teams) {
        if (team.code === "TBD") continue;
        const t = toTeam(team);
        if (!teamsMap.has(t.id)) teamsMap.set(t.id, t);
      }
    }
  };

  for (const entry of data.data.standings) {
    for (const stage of entry.stages) {
      const isRegular = REGULAR_STAGE_SLUGS.has(stage.slug ?? "");
      const isBracket = isBracketStage(stage.slug);
      const isPlayIn = isPlayInStage(stage.slug);
      for (const section of stage.sections) {
        // Ranked nowhere (no table until it is played), so its teams and
        // matches are only here.
        if (stage.slug === "swiss") {
          const matches = section.matches ?? [];
          addTeams(matches);
          swissMatches.push(...matches);
        }
        // Standings rows come from regular-season rankings.
        if (isRegular) {
          for (const ranking of section.rankings ?? []) {
            for (const team of ranking.teams) {
              const t = toTeam(team);
              if (!teamsMap.has(t.id)) teamsMap.set(t.id, t);
              rows.push({
                position: ranking.ordinal,
                teamId: t.id,
                wins: team.record?.wins ?? 0,
                losses: team.record?.losses ?? 0,
                ...(section.name ? { group: section.name } : {}),
              });
            }
          }
        }
        // An international event's play-ins: a bracket of their own, before
        // the event's main stage. A league's (LCK's) stay out of its playoffs.
        const playInMatches = isPlayIn ? (section.matches ?? []) : [];
        if (playInMatches.length > 0) {
          addTeams(playInMatches);
          playInSections.push({ name: section.name ?? null, matches: playInMatches });
        }
        // Bracket matches come from the playoff stages, split into rounds below.
        if (isBracket) {
          const sectionMatches = section.matches ?? [];
          if (sectionMatches.length === 0) continue;
          addTeams(sectionMatches);
          playoffSections.push({
            name: section.name ?? null,
            matches: sectionMatches,
          });
        }
      }
    }
  }

  const unique = rows.filter(
    (row, idx, arr) => arr.findIndex((r) => r.teamId === row.teamId) === idx,
  );
  // One table's name ("Regular Season") labels nothing; only groups are named.
  const grouped = new Set(unique.map((r) => r.group)).size > 1;
  const dedupedStandings = grouped
    ? unique
    : unique.map(({ position, teamId, wins, losses }) => ({ position, teamId, wins, losses }));

  return {
    teams: Array.from(teamsMap.values()),
    standings: dedupedStandings,
    playoffSections,
    playInSections,
    swissMatches,
  };
}

/**
 * Whether a scheduled event belongs to the tournament on screen.
 *
 * A league's schedule pages run across tournaments: LEC's newest page carried
 * the spring split alongside the summer one, and Worlds' carried last year's
 * knockouts. A day either side absorbs time zones.
 */
function withinTournament(
  startTime: string,
  tournament: LolesportsTournament | null,
): boolean {
  if (!tournament) return true;
  const day = startTime.slice(0, 10);
  const shiftDay = (date: string, by: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + by);
    return d.toISOString().slice(0, 10);
  };
  return shiftDay(tournament.startDate, -1) <= day && day <= shiftDay(tournament.endDate, 1);
}

async function fetchSchedulePage(
  leagueId: string,
  signal: AbortSignal,
  pageToken?: string,
): Promise<LolesportsSchedulePage> {
  const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
  const data = await fetchLolesports<{ data: { schedule: LolesportsSchedulePage } }>(
    `/getSchedule?leagueId=${leagueId}${page}`,
    signal,
  );
  return data.data.schedule;
}

/**
 * The tournament's events: off the league's schedule, or failing that its
 * completed events, so a split with standings always has its matches too.
 */
async function getTournamentEvents(
  leagueId: string,
  tournament: LolesportsTournament | null,
  signal: AbortSignal,
): Promise<LolesportsEvent[]> {
  const scheduled = await findInSchedule(leagueId, tournament, signal);
  if (scheduled.length > 0 || !tournament) return scheduled;
  // Lolesports lists only the matches with a VOD here (four of LPL's split 3
  // 2026, none of its final), so it is the last resort, not the source.
  return getCompletedEvents(tournament.id, signal);
}

/** Every completed event of a tournament. They come without a type or state. */
async function getCompletedEvents(tournamentId: string, signal: AbortSignal): Promise<LolesportsEvent[]> {
  const data = await fetchLolesports<{
    data: { schedule: { events: Omit<LolesportsEvent, "type" | "state">[] } };
  }>(`/getCompletedEvents?tournamentId=${tournamentId}`, signal);
  return data.data.schedule.events.map((e) => ({ ...e, type: "match", state: "completed" }));
}

/**
 * The tournament's events off the league's schedule.
 *
 * The first page is the league's newest. Once next season is scheduled it can
 * hold nothing but next season, and the split on screen — the one that last
 * ended — kept its standings and lost every match. So while a page has none of
 * the tournament and starts after it ended, the page before it is read too.
 */
async function findInSchedule(
  leagueId: string,
  tournament: LolesportsTournament | null,
  signal: AbortSignal,
): Promise<LolesportsEvent[]> {
  let page = await fetchSchedulePage(leagueId, signal);
  for (let read = 1; ; read++) {
    const events = page.events.filter((e) => withinTournament(e.startTime, tournament));
    if (events.length > 0 || !tournament || read >= SCHEDULE_PAGES) return events;
    const earliest = page.events.reduce<string | null>(
      (min, e) => (min === null || e.startTime < min ? e.startTime : min),
      null,
    );
    // A page that reaches back past the tournament without any of it means
    // there is none of it to find.
    if (!earliest || earliest.slice(0, 10) <= tournament.endDate || !page.pages?.older) {
      return events;
    }
    // A failed page throws: answered without it, the split would be kept
    // for the cache's window with none of its matches.
    page = await fetchSchedulePage(leagueId, signal, page.pages.older);
  }
}

async function getSchedule(
  leagueId: string,
  tournament: LolesportsTournament | null,
  signal: AbortSignal,
): Promise<{
  matches: LolMatch[];
  extraTeams: Team[];
  blockByMatchId: Map<string, string>;
  scheduleByMatchId: Map<string, ScheduledMatch>;
}> {
  const events = await getTournamentEvents(leagueId, tournament, signal);

  const teamsMap = new Map<string, Team>();
  const matches: LolMatch[] = [];
  const blockByMatchId = new Map<string, string>();
  const scheduleByMatchId = new Map<string, ScheduledMatch>();

  for (const event of events) {
    if (event.type !== "match" || !event.match) continue;
    if (event.blockName) blockByMatchId.set(event.match.id, event.blockName);
    scheduleByMatchId.set(event.match.id, {
      date: event.startTime,
      bestOf: event.match.strategy?.count ?? 1,
    });
    const [home, away] = event.match.teams;
    if (!home || !away || home.code === "TBD" || away.code === "TBD") continue;

    const homeTeam = toTeam(home);
    const awayTeam = toTeam(away);
    if (!teamsMap.has(homeTeam.id)) teamsMap.set(homeTeam.id, homeTeam);
    if (!teamsMap.has(awayTeam.id)) teamsMap.set(awayTeam.id, awayTeam);

    const status = toMatchStatus(event.state);
    const isCompleted = status === "ft" || status === "live";

    matches.push({
      id: event.match.id,
      homeTeamId: homeTeam.id,
      awayTeamId: awayTeam.id,
      // A completed event missing `result` renders "—", not a fake 0–0.
      homeScore: isCompleted ? (home.result?.gameWins ?? null) : null,
      awayScore: isCompleted ? (away.result?.gameWins ?? null) : null,
      bestOf: (event.match.strategy?.count ?? 1) as 1 | 3 | 5,
      date: event.startTime,
      status,
      stageLabel: event.blockName,
    });
  }

  return {
    matches: orderMatchesForDisplay(
      matches,
      (m) => m.date,
      (m) => m.status
    ),
    extraTeams: Array.from(teamsMap.values()),
    blockByMatchId,
    scheduleByMatchId,
  };
}

function prettifyTournamentSlug(slug: string): string {
  // "lec_split_2_2026" → "Split 2"
  const parts = slug.split("_");
  const splitIdx = parts.findIndex((p) => p.toLowerCase() === "split");
  if (splitIdx >= 0 && parts[splitIdx + 1]) {
    return `Split ${parts[splitIdx + 1]}`;
  }
  // Capitalise everything except the league code and year
  return parts
    .filter((p) => !/^\d{4}$/.test(p))
    .slice(1)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function seasonOf(tournament: LolesportsTournament | null): string {
  return tournament?.startDate.slice(0, 4) ?? String(new Date().getFullYear());
}

/** "Worlds 2026", "LEC Split 3". */
function tournamentName(
  target: TargetLeague,
  league: LolesportsLeague,
  tournament: LolesportsTournament | null,
): string {
  if (target.international) return `${league.name} ${seasonOf(tournament)}`;
  // By the region, not the feed's slug: Brazil's is "cblol-brazil".
  const name = target.region.toUpperCase();
  return tournament
    ? `${name} ${prettifyTournamentSlug(tournament.slug)}`
    : `${name} ${seasonOf(tournament)}`;
}

async function fetchSplit(
  target: TargetLeague,
  league: LolesportsLeague,
  tournament: LolesportsTournament | null,
  season: LolesportsTournament[],
  signal: AbortSignal,
): Promise<LolSplit> {
  const noStandings = {
    teams: [] as Team[],
    standings: [] as LolStanding[],
    playoffSections: [] as PlayoffSection[],
    playInSections: [] as PlayoffSection[],
    swissMatches: [] as LolesportsStandingsMatch[],
  };
  const [standingsRes, scheduleRes] = await Promise.all([
    // Thrown, not defaulted: a split without its table would be cached as if
    // it had none.
    tournament ? getStandingsAndPlayoffs(tournament.id, signal) : Promise.resolve(noStandings),
    getSchedule(league.id, tournament, signal),
  ]);
  // Built here rather than with the standings: the rounds are named by the
  // schedule's blocks.
  const stage = (sections: PlayoffSection[]) =>
    sections.length > 0
      ? buildStageBracket(sections, scheduleRes.blockByMatchId, scheduleRes.scheduleByMatchId)
      : undefined;
  const playoffStage = stage(standingsRes.playoffSections);
  const playoffs = playoffStage?.rounds;
  // Only an international event's: a league's play-ins decide its bracket's
  // last seeds and are not a stage worth a tab.
  const playIns = target.international ? stage(standingsRes.playInSections) : undefined;
  const swiss = buildSwissStage(standingsRes.swissMatches, scheduleRes.scheduleByMatchId);

  const teamsMap = new Map<string, Team>();
  for (const t of [...standingsRes.teams, ...scheduleRes.extraTeams]) {
    if (!teamsMap.has(t.id)) teamsMap.set(t.id, t);
  }
  const teams = Array.from(teamsMap.values());

  const standingsWithForm = standingsRes.standings.map((row) => ({
    ...row,
    form: deriveFormFromMatches(scheduleRes.matches, row.teamId),
  }));

  const champion = findChampion(playoffs);

  return {
    region: target.region,
    name: tournamentName(target, league, tournament),
    season: seasonOf(tournament),
    ...(tournament ? { tournamentId: tournament.id } : {}),
    // A league's earlier splits this season, to move between from inside it.
    ...(!target.international && season.length > 1
      ? { seasonSplits: season.map((t) => ({ id: t.id, name: tournamentName(target, league, t) })) }
      : {}),
    ...(target.international ? { international: true } : {}),
    teams,
    standings: standingsWithForm,
    matches: scheduleRes.matches.slice(0, 24),
    ...(playIns && playIns.rounds.length > 0
      ? { playIns: playIns.rounds, ...(playIns.links ? { playInLinks: playIns.links } : {}) }
      : {}),
    ...(swiss ? { swiss } : {}),
    playoffs,
    ...(playoffStage?.links ? { playoffLinks: playoffStage.links } : {}),
    ...(champion ? { champion } : {}),
  };
}

type FetchedSplit = {
  split: LolSplit;
  tournament: LolesportsTournament | null;
  /** An international event that is no longer the one being played: it goes by its end date. */
  over?: boolean;
};

/**
 * The current international event, then the regional splits being played
 * today, then the rest by how recently they ended. The dashboard card shows
 * the first: in a fixed league order it would have kept LEC's September final
 * up after LCK and LPL had started the new season.
 */
function orderSplits(fetched: FetchedSplit[], today = todayIso()): LolSplit[] {
  const rank = ({ split, tournament, over }: FetchedSplit): number => {
    if (split.international && !over) return 0;
    if (tournament && tournament.startDate <= today && today <= tournament.endDate) return 1;
    return 2;
  };
  return [...fetched]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (rank(a) === 2
          ? (b.tournament?.endDate ?? "").localeCompare(a.tournament?.endDate ?? "")
          : 0),
    )
    .map(({ split }) => split);
}

async function fetchLolDataFromApi(): Promise<LolData> {
  const today = todayIso();
  const signal = upstreamSignal();
  // One leagues list for every target; it was being fetched once per region.
  const leagues = await fetchLolesports<{ data: { leagues: LolesportsLeague[] } }>(
    "/getLeagues",
    signal,
  );
  const targets = TARGET_LEAGUES.flatMap((target) => {
    const league = leagues.data.leagues.find((l) => l.slug.toLowerCase() === target.slug);
    return league ? [{ target, league }] : [];
  });
  // Every league's tournaments before any split: whether an international
  // event is still the one to show depends on when the regional ones start.
  // A league that fails fails the read, so the last full answer is kept
  // rather than one without that region.
  const listed = await Promise.all(
    targets.map(async ({ target, league }) => ({
      target,
      league,
      ...(await getLeagueTournaments(league.id, today, signal)),
    })),
  );
  const regionalStarts = listed.flatMap((l) =>
    !l.target.international && l.current ? [l.current.startDate] : [],
  );

  const fetched = await Promise.all(
    listed.map(async ({ target, league, current, season }): Promise<FetchedSplit | null> => {
      // The event being played leads; this season's earlier ones (MSI in
      // October) stay to be looked back on. Last season's do not.
      const isCurrent = target.international && isCurrentEvent(current, regionalStarts, today);
      const thisSeason = current !== null && current.startDate.slice(0, 4) === today.slice(0, 4);
      if (target.international && !isCurrent && !thisSeason) return null;
      return {
        split: await fetchSplit(target, league, current, season, signal),
        tournament: current,
        ...(target.international && !isCurrent ? { over: true } : {}),
      };
    }),
  );
  const live = fetched.filter(
    (f): f is FetchedSplit => f !== null && f.split.teams.length > 0,
  );
  if (live.length === 0) {
    throw new Error("Lolesports returned no splits");
  }

  const upcoming = listed
    .flatMap(({ target, league, next }): LolUpcoming[] =>
      next
        ? [{ region: target.region, name: tournamentName(target, league, next), startDate: next.startDate }]
        : [],
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return { splits: orderSplits(live, today), upcoming };
}

/**
 * One of a league's splits this season, for the view to move to from the
 * split on screen. Only a tournament of that league, of this season and
 * started, is read — the id arrives from the browser. A day's cache: a split
 * that is over does not change, and the one being played is the feed's.
 * A league or a split Lolesports does not list is thrown, not answered null:
 * a null would be kept for the day, past the moment the split appears.
 */
async function fetchLeagueSplit(region: LolRegion, tournamentId: string): Promise<LolSplit | null> {
  const target = TARGET_LEAGUES.find((t) => t.region === region && !t.international);
  if (!target) return null;
  const signal = upstreamSignal();
  const leagues = await fetchLolesports<{ data: { leagues: LolesportsLeague[] } }>("/getLeagues", signal);
  const league = leagues.data.leagues.find((l) => l.slug.toLowerCase() === target.slug);
  if (!league) throw new Error(`Lolesports lists no league ${target.slug}`);
  const { season } = await getLeagueTournaments(league.id, todayIso(), signal);
  const tournament = season.find((t) => t.id === tournamentId);
  if (!tournament) throw new Error(`Lolesports lists no split ${tournamentId} for ${target.slug} this season`);
  return fetchSplit(target, league, tournament, season, signal);
}

export const getLolSplit = cachedFeed(
  "Lolesports split",
  fetchLeagueSplit,
  (): LolSplit | null => null,
  ["lolesports:split"],
  { revalidate: 86_400, tags: ["sports:lol"] },
);

export const getLolData = cachedFeed(
  "Lolesports",
  fetchLolDataFromApi,
  () => LOL_DATA,
  ["lolesports:lol-data"],
  { revalidate: REVALIDATE_SECONDS, tags: ["sports:lol"] },
);

/** Pure mappers, exported for their tests — nothing here touches the network. */
export const __testing = {
  deriveFormFromMatches,
  fetchLeagueSplit,
  isCurrentEvent,
  orderSplits,
  pickActiveTournament,
  pickNextTournament,
  seasonSoFar,
  withinTournament,
};
