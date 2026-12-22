import { calendarDayInTimeZone, formatDay } from "@/lib/utils/date";
import type {
  BracketMatch,
  BracketRound,
  DashboardBracket,
  DashboardBracketSide,
  DashboardMatch,
  DashboardSide,
  DashboardSportCard,
  DashboardTable,
  DashboardTableRow,
  Match,
  Team,
} from "@/types/sports";

/** Games in a card's lead box, played and to come. */
const CARD_SLIDES = 5;
/** Of them, the most of yesterday's and today's results… */
const CARD_RECENT = 3;
/** …and the fewest still to come, when there are some. */
const CARD_UPCOMING = 2;
/** Rows of a card's table. */
export const CARD_ROWS = 5;

export type CardBase = Pick<DashboardSportCard, "sportId" | "label" | "emoji">;

/** The reader's zone and the moment, for "yesterday" and "today" on their calendar. */
export type CardClock = { timeZone: string; now: number };

export function utcClock(): CardClock {
  return { timeZone: "UTC", now: Date.now() };
}

/**
 * One table per group (a conference, a league), its first `CARD_ROWS` teams
 * by position; a group with nobody in it is left out.
 */
export function groupTables<S extends { position: number; teamId: string }, G extends string>(
  standings: S[],
  teams: Map<string, Team>,
  groupOf: (s: S) => G,
  groups: ReadonlyArray<{ id: NoInfer<G>; label: string }>,
  record: (s: S) => string
): DashboardTable[] {
  return groups
    .map(({ id, label }) => ({
      id,
      label,
      rows: standings
        .filter((s) => groupOf(s) === id)
        .sort((a, b) => a.position - b.position)
        .slice(0, CARD_ROWS)
        .map((s) => teamRow(s.position, teams.get(s.teamId), s.teamId, record(s))),
    }))
    .filter((t) => t.rows.length > 0);
}

/** How long a decided event still reads as "Just finished" on its card. */
export const JUST_FINISHED_MS = 14 * 86_400_000;

/** How many rounds a card's bracket has room for: the last ones, down to the final. */
export const BRACKET_ROUNDS = 3;
/**
 * And how many ties a round may have: the quarter-finals' four. An event in
 * its round of 32 has no bracket on the card — a column of sixteen ties made
 * the card, and the one beside it, several screens tall.
 */
export const BRACKET_TIES = 4;
export const fitsCard = (round: { ties: unknown[] }): boolean => round.ties.length > 0 && round.ties.length <= BRACKET_TIES;

/**
 * The round a knockout is in — the first with a tie still open that somebody
 * is drawn into — when it is bigger than a card's bracket: the draw waits for
 * the last eight, and until then the card shows neither.
 */
export function bigRoundOn(rounds: BracketRound[] | undefined): BracketRound | undefined {
  const round = (rounds ?? []).find((r) => r.matches.some((m) => !m.winnerTeamId && (m.homeTeamId || m.awayTeamId)));
  return round && round.matches.length > BRACKET_TIES ? round : undefined;
}

/**
 * A two-legged tie nobody is drawn into yet reaches us as one tie per leg —
 * a feed cannot pair fixtures without clubs. Read as they come, a semi-final
 * showed four slots, or the one club already through twice.
 */
export type BracketTie = DashboardBracket["rounds"][number]["ties"][number];

function withoutSpareLegs(ties: BracketTie[], feeding: number | undefined): BracketTie[] {
  const alone = new Set<string>();
  const once = ties.filter((t) => {
    if (t.home.tbd === t.away.tbd) return true;
    const known = t.home.tbd ? t.away : t.home;
    const key = known.code + known.name;
    if (alone.has(key)) return false;
    alone.add(key);
    return true;
  });
  const slots = feeding === undefined ? once.length : Math.ceil(feeding / 2);
  if (feeding === undefined || once.length <= slots || once.length > feeding) return once;
  let spare = once.length - slots;
  return once.filter((t) => !(t.home.tbd && t.away.tbd && spare-- > 0));
}

/**
 * A home-and-away tie's goals while it is still open: the legs scored so far.
 * Its aggregate is only set once both are over, so the final stood without a
 * score for the days between its two legs.
 */
function goalsSoFar(match: BracketMatch, key: "homeScore" | "awayScore"): number | null {
  const scored = (match.legs ?? []).filter((leg) => leg.homeScore !== null && leg.awayScore !== null);
  return scored.length > 0 ? scored.reduce((sum, leg) => sum + (leg[key] ?? 0), 0) : null;
}

/** A knockout between teams, for a card: LoL's events, a league's postseason. */
export function teamBracket(
  label: string,
  playoffs: BracketRound[] | undefined,
  teams: Map<string, Team>
): DashboardBracket | undefined {
  const nobody: DashboardBracketSide = { name: "To be decided", code: "TBD", score: null, winner: false, tbd: true };
  // A feed's own stand-in for a slot ("TBD Away", ESPN's for the winner of
  // MLS's wild card) is nobody yet either, not a club with a crest.
  const entrant = (id: string | null, score: number | null | undefined, winner: boolean): DashboardBracketSide => {
    const team = id ? teams.get(id) : undefined;
    if (!id || /^tbd\b/i.test(team?.shortName ?? team?.name ?? "")) return nobody;
    return side(team, id, score ?? null, winner);
  };
  const all = (playoffs ?? [])
    // The third-place game is no step towards the final, and would take a column from one.
    .filter((round) => round.id !== "third-place")
    .map((round) => ({
      label: round.label,
      ties: round.matches
        .filter((m) => m.side !== "lower")
        .map((m) => ({
          id: m.id,
          // A two-legged tie is read by its aggregate.
          home: entrant(m.homeTeamId, m.aggregateHome ?? m.homeScore ?? goalsSoFar(m, "homeScore"), Boolean(m.homeTeamId) && m.winnerTeamId === m.homeTeamId),
          away: entrant(m.awayTeamId, m.aggregateAway ?? m.awayScore ?? goalsSoFar(m, "awayScore"), Boolean(m.awayTeamId) && m.winnerTeamId === m.awayTeamId),
          decided: Boolean(m.winnerTeamId),
          playedAt: m.date,
          // Home and away: each game beside the aggregate, or two legs read as one score.
          ...(m.legs?.length && {
            legs: m.legs.map((leg) => ({ home: leg.homeScore, away: leg.awayScore, playedAt: leg.date })),
            ...(m.penalties && { penalties: m.penalties }),
          }),
          // A best-of series: its games behind the wins.
          ...(m.games?.length && {
            games: m.games.map((game) => ({ home: game.homeScore, away: game.awayScore, playedAt: game.date })),
          }),
        })),
    }))
    .filter((round) => round.ties.length > 0)
    .map((round, i, list) => ({ ...round, ties: withoutSpareLegs(round.ties, list[i - 1]?.ties.length) }))
    // A preliminary round — fewer ties than the round it feeds (MLS's wild
    // card) — is no column of the bracket: alone, it read as the whole of it.
    .filter((round, i, list) => i === list.length - 1 || round.ties.length >= list[i + 1].ties.length);
  // Only from the last eight: a round of sixteen has no room on a card, so
  // while one is being played there is no bracket. Then the last three
  // rounds, their sides "TBD" until known.
  const playing = all.findIndex((round) => round.ties.some((t) => !t.decided));
  if (playing !== -1 && all[playing].ties.length > BRACKET_TIES) return undefined;
  // The round being played leads, unless too few follow it to fill the card.
  const tail = Math.max(0, all.length - BRACKET_ROUNDS);
  let start = playing === -1 ? tail : Math.min(playing, tail);
  while (start < all.length && all[start].ties.length > BRACKET_TIES) start++;
  const rounds = all.slice(start, start + BRACKET_ROUNDS);
  const drawn = rounds.some((round) => round.ties.some((t) => !t.home.tbd || !t.away.tbd));
  return drawn ? { label, short: "Bracket", rounds } : undefined;
}

/**
 * The day before the reader's today, `YYYY-MM-DD`: an event whose last day is
 * this or later and has a winner still leads its card, so a Sunday final's
 * champion is there all Monday.
 */
function yesterdayOf(clock: CardClock): string {
  const today = calendarDayInTimeZone(new Date(clock.now), clock.timeZone).getTime();
  return new Date(today - 86_400_000).toISOString().slice(0, 10);
}

/**
 * The event a tour's card leads with: one won yesterday or today on the
 * reader's calendar, with its winner, then the one on, else the next to start.
 */
export function leadEvent<E extends { status: "completed" | "live" | "upcoming"; startDate: string; endDate: string }>(
  events: readonly E[],
  wonBy: (e: E) => string | undefined,
  clock: CardClock
): E | undefined {
  const yesterday = yesterdayOf(clock);
  return (
    events.findLast((e) => e.status === "completed" && e.endDate >= yesterday && wonBy(e) !== undefined) ??
    events.find((e) => e.status === "live") ??
    events.filter((e) => e.status === "upcoming").sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  );
}

export function teamsById(teams: Team[]): Map<string, Team> {
  return new Map(teams.map((t) => [t.id, t]));
}

export function teamRow(position: number, team: Team | undefined, id: string, value: string): DashboardTableRow {
  return {
    position,
    name: team?.shortName ?? id,
    image: team?.logoUrl ? { url: team.logoUrl, kind: "logo" } : undefined,
    code: team?.code,
    color: team?.primaryColor,
    value,
  };
}

export const FINISHED = new Set<Match["status"]>(["ft", "aet", "pen"]);

/**
 * A football-style card's lead games, from its feed's matches. A postponed or
 * cancelled game has no score to show and is no one's next game: left out.
 */
export function featuredAndFollowing(
  all: Match[],
  teams: Map<string, Team>,
  clock: CardClock
): Pick<DashboardSportCard, "featured" | "following" | "matches"> {
  const games = all.filter((m) => m.status !== "postponed" && m.status !== "cancelled").map((m) => cardMatch(m, teams));
  return { ...leadGames(games, clock), matches: [] };
}

/**
 * A league card's lead: its games, or with none in the feed (the season is
 * over) the champion its bracket's final names, as a racquet card leads with
 * the tournament just won.
 */
export function leadOrChampion(
  games: Match[],
  playoffs: BracketRound[] | undefined,
  teams: Map<string, Team>,
  clock: CardClock
): Pick<DashboardSportCard, "featured" | "following" | "matches" | "event" | "bracket"> {
  // The bracket from the round it fits a card (the last eight) on, games or
  // no games: it is how the postseason is read while it is played, too.
  const bracket = teamBracket("Postseason bracket", playoffs, teams);
  const lead = { ...featuredAndFollowing(games, teams, clock), bracket };
  if (lead.featured) return lead;
  const round = playoffs?.find((r) => r.id === "final");
  const final = round?.matches.at(-1);
  if (!round || !final?.winnerTeamId) return lead;
  const beatenId = final.winnerTeamId === final.homeTeamId ? final.awayTeamId : final.homeTeamId;
  const wins = [final.homeScore, final.awayScore].filter((n) => n != null).sort((x, y) => y - x);
  const recent = final.date !== undefined && clock.now - new Date(final.date).getTime() < JUST_FINISHED_MS;
  return {
    matches: [],
    bracket,
    event: {
      name: round.label,
      detail: [final.bestOf && `Best of ${final.bestOf}`, final.date && formatDay(final.date, clock.timeZone)]
        .filter(Boolean)
        .join(" · "),
      status: "completed",
      label: recent ? undefined : "Season champions",
      winner: teams.get(final.winnerTeamId)?.shortName ?? final.winnerTeamId,
      winnerFace: teams.get(final.winnerTeamId),
      runnerUp: beatenId ? (teams.get(beatenId)?.code ?? beatenId) : undefined,
      score: wins.length === 2 ? `${wins[0]}–${wins[1]}` : undefined,
    },
  };
}

/**
 * The games a card's lead box steps through, in the order they are played:
 * yesterday's and today's results on the reader's calendar (the latest
 * `CARD_RECENT`), whatever is live, then the next ones — `CARD_SLIDES` in all,
 * at least `CARD_UPCOMING` of them still to come when there are some. With
 * nothing played lately and nothing ahead, the latest results.
 */
export function leadGames(games: DashboardMatch[], clock: CardClock): Pick<DashboardSportCard, "featured" | "following"> {
  const byStart = [...games].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const dayOf = (instant: string | number): string =>
    calendarDayInTimeZone(new Date(instant), clock.timeZone).toISOString().slice(0, 10);
  // UTC midnight of the reader's today, a day back: calendar arithmetic, no DST.
  const yesterday = new Date(calendarDayInTimeZone(new Date(clock.now), clock.timeZone).getTime() - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const results = byStart.filter((g) => g.status === "result");
  const recent = results.filter((g) => dayOf(g.startsAt) >= yesterday);
  const live = byStart.filter((g) => g.status === "live");
  const ahead = byStart.filter((g) => g.status === "upcoming");

  let picked: DashboardMatch[];
  if (recent.length + live.length + ahead.length === 0) {
    picked = results.slice(-CARD_SLIDES);
  } else {
    const keptRecent = Math.min(recent.length, CARD_RECENT);
    const upcoming = ahead.slice(0, Math.max(CARD_UPCOMING, CARD_SLIDES - live.length - keptRecent));
    const room = Math.min(keptRecent, Math.max(0, CARD_SLIDES - live.length - upcoming.length));
    picked = [...recent.slice(recent.length - room), ...live, ...upcoming];
  }
  const [featured, ...following] = picked;
  return featured ? { featured, following } : { following: [] };
}

export function side(team: Team | undefined, id: string, score: number | null, winner: boolean): DashboardSide {
  return {
    name: team?.shortName ?? id,
    code: team?.code ?? id.slice(0, 3).toUpperCase(),
    logoUrl: team?.logoUrl,
    color: team?.primaryColor,
    score,
    winner,
  };
}

export function cardMatch(match: Match, teams: Map<string, Team>): DashboardMatch {
  const homeTeam = teams.get(match.homeTeamId);
  const awayTeam = teams.get(match.awayTeamId);
  const started = match.status !== "scheduled";
  const home = started ? match.homeScore : null;
  const away = started ? match.awayScore : null;
  const decided = FINISHED.has(match.status) && home !== null && away !== null;
  // A shoot-out decides a level score; it is kept out of the score itself.
  const homeAhead =
    decided && (home > away || (home === away && (match.penalties?.home ?? 0) > (match.penalties?.away ?? 0)));
  const awayAhead =
    decided && (away > home || (home === away && (match.penalties?.away ?? 0) > (match.penalties?.home ?? 0)));
  return {
    id: match.id,
    home: side(homeTeam, match.homeTeamId, home, homeAhead),
    away: side(awayTeam, match.awayTeamId, away, awayAhead),
    status: matchTone(match),
    startsAt: match.kickoff,
    label: match.stageLabel,
    minute: match.status === "live" ? match.minute : undefined,
    ...(decided && match.highlightsId && { highlightsId: match.highlightsId }),
  };
}

export function matchTone(match: Match): DashboardMatch["status"] {
  if (match.status === "live") return "live";
  if (match.status === "scheduled") return "upcoming";
  return "result";
}
