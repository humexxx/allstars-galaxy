import { tournamentPath } from "@/lib/sports/paths";
import { topSeeds } from "@/lib/sports/racquet";
import { formatDayRange } from "@/lib/utils/date";
import type {
  BracketRound,
  DashboardBracket,
  DashboardSportCard,
  DashboardTableRow,
  PlayerRanking,
  RacquetData,
  RacquetDraw,
  RacquetSport,
  RacquetTournament,
  Team,
} from "@/types/sports";

import {
  BRACKET_ROUNDS,
  CARD_ROWS,
  bigRoundOn,
  fitsCard,
  leadEvent,
  teamsById,
  utcClock,
  type CardBase,
  type CardClock,
} from "./shared";

/**
 * A racquet event's draw for its card: the last rounds, each side by surname
 * (a pair's two) with the sets it won. A tie nobody is drawn into yet is left
 * out, so an event under way shows the rounds it has reached.
 */
function racquetBracket(
  name: string,
  rounds: BracketRound[] | undefined,
  players: Team[],
  pairs: boolean
): DashboardBracket | undefined {
  const byId = teamsById(players);
  const entrant = (id: string, sets: number | null, winner: boolean): DashboardBracket["rounds"][number]["ties"][number]["home"] => {
    const p = byId.get(id);
    const shortName = p?.shortName ?? id;
    return {
      name: shortName,
      // "Coello/Tapia"; a player goes by the surname ("T. Fritz" → "Fritz").
      code: pairs ? shortName.replace(" / ", "/") : (shortName.split(" ").at(-1) ?? shortName),
      score: sets,
      winner,
      photos: pairs ? (p?.photos ?? []) : [p?.logoUrl ?? null],
      seed: p && /^\d+$/.test(p.code.trim()) ? p.code.trim() : undefined,
    };
  };
  if (bigRoundOn(rounds)) return undefined;
  const drawn = (rounds ?? [])
    .map((round) => ({
      label: round.label,
      ties: round.matches.flatMap((m) => {
        if (!m.homeTeamId || !m.awayTeamId) return [];
        const played = (m.legs ?? []).filter((leg) => leg.homeScore !== null && leg.awayScore !== null);
        // A set is won at six with two clear, or at seven: the one in play is nobody's yet.
        const took = (a: number, b: number): boolean => a > b && a >= 6 && (a - b >= 2 || a === 7);
        const sets = (home: boolean): number | null =>
          played.length === 0
            ? null
            : played.filter((leg) =>
                home ? took(leg.homeScore!, leg.awayScore!) : took(leg.awayScore!, leg.homeScore!)
              ).length;
        return [
          {
            id: m.id,
            home: entrant(m.homeTeamId, sets(true), m.winnerTeamId === m.homeTeamId),
            away: entrant(m.awayTeamId, sets(false), m.winnerTeamId === m.awayTeamId),
            decided: Boolean(m.winnerTeamId),
            playedAt: m.date ?? played.at(-1)?.date,
          },
        ];
      }),
    }))
    .filter(fitsCard)
    .slice(-BRACKET_ROUNDS);
  return drawn.length > 0 ? { label: `${name} draw`, short: "Draw", rounds: drawn } : undefined;
}

/**
 * What a tour's card leads with in a gap between events: the next on the
 * season's calendar, else the last one played.
 *
 * The scoreboard only carries an event once its draw is out, so in the weeks
 * after the tour finals the feed had nothing on or next and the card's lead
 * row stood empty over the rankings.
 */
function betweenEvents(data: RacquetData): RacquetTournament | undefined {
  const scored = new Map(data.tournaments.map((t) => [t.id, t]));
  const season = (data.calendar ?? []).map((entry): RacquetTournament => scored.get(entry.id) ?? { ...entry, location: "" });
  const all = season.length > 0 ? season : data.tournaments;
  return (
    all.filter((e) => e.status === "upcoming").sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ??
    all.filter((e) => e.status === "completed").sort((a, b) => a.endDate.localeCompare(b.endDate)).at(-1)
  );
}

/**
 * The draw of the event a tour's card leads with, when the feed did not ship
 * it (it ships only the featured and the current one's): the card's faces come
 * from it. A provider that fails costs the faces, not the card.
 */
export async function leadDraw(
  data: RacquetData,
  clock: CardClock,
  load: (tournamentId: string) => Promise<RacquetDraw | null>
): Promise<RacquetDraw | null> {
  const event = leadEvent(data.tournaments, (t) => t.champion, clock);
  if (!event || event.status === "upcoming" || event.bracket?.length) return null;
  return load(event.id).catch(() => null);
}

/** The lead event's three best seeds and, once it is won, the winner: the faces on its card. */
function eventFaces(
  rounds: BracketRound[] | undefined,
  players: Team[],
  rankings: PlayerRanking[],
  pairs: boolean
): Pick<NonNullable<DashboardSportCard["event"]>, "seeds" | "winnerFace" | "profiles"> {
  if (!rounds?.length) return {};
  const seeds = topSeeds({ rounds, players });
  // Only a played final has a winner, so an event still on shows none.
  const winnerId = rounds.find((r) => r.id === "final")?.matches.at(-1)?.winnerTeamId;
  const winnerFace = winnerId ? players.find((p) => p.id === winnerId) : undefined;
  const shown = [...seeds, ...(winnerFace ? [winnerFace] : [])];
  const profiles = Object.fromEntries(
    shown.map((p) => [p.id, { ranking: rankingOf(p, rankings, pairs), result: resultIn(rounds, p.id) }])
  );
  return {
    ...(seeds.length > 0 && { seeds }),
    ...(winnerFace && { winnerFace }),
    ...(shown.length > 0 && { profiles }),
  };
}

/**
 * Where an entry stands on the tour. A player is matched on the name the draw
 * and the rankings both print; a padel pair, whose draw carries surnames only,
 * on each surname — and only when exactly one ranked player has it.
 */
function rankingOf(entry: Team, rankings: PlayerRanking[], pairs: boolean): string | undefined {
  if (!pairs) {
    const r = rankings.find((p) => p.shortName === entry.shortName);
    return r ? `#${r.position} · ${r.points.toLocaleString("en-US")} pts` : undefined;
  }
  const places = entry.shortName.split(" / ").map((surname) => {
    const named = rankings.filter((p) => p.shortName.split(" ").at(-1) === surname.trim().split(" ").at(-1));
    return named.length === 1 ? `#${named[0].position}` : null;
  });
  return places.every((p) => p !== null) ? places.join(" / ") : undefined;
}

/** How far an entry got: the last round it is drawn into, and whether it won there. */
function resultIn(rounds: BracketRound[], id: string): string | undefined {
  const reached = rounds.findLast((r) => r.matches.some((m) => m.homeTeamId === id || m.awayTeamId === id));
  const tie = reached?.matches.find((m) => m.homeTeamId === id || m.awayTeamId === id);
  if (!reached || !tie) return undefined;
  if (!tie.winnerTeamId) return `In the ${reached.label}`;
  if (tie.winnerTeamId !== id) return `Lost in the ${reached.label}`;
  return reached.id === "final" ? "Champion" : `Won the ${reached.label}`;
}

/** The men's tour only, so no championship to pick: the hub follows no women's tour. */
export function racquetCard(
  base: CardBase & { sportId: RacquetSport },
  data: RacquetData,
  context: string,
  clock: CardClock = utcClock(),
  draw: RacquetDraw | null = null
): DashboardSportCard {
  const lead = leadEvent(data.tournaments, (t) => t.champion, clock);
  const between = lead ? undefined : betweenEvents(data);
  const event = lead ?? between;
  const rounds = draw?.rounds ?? event?.bracket;
  const players = draw?.players ?? data.drawPlayers ?? [];
  const faces = event ? eventFaces(rounds, players, data.rankings, base.sportId === "padel") : {};
  // An event still to start has no draw worth a column: the rankings stand alone.
  const pairs = base.sportId === "padel";
  const bracket =
    event && event.status !== "upcoming" ? racquetBracket(event.name, rounds, players, pairs) : undefined;
  return {
    ...base,
    context,
    event: event
      ? {
          name: event.name,
          detail: [event.location, event.surface, formatDayRange(event.startDate, event.endDate)]
            .filter(Boolean)
            .join(" · "),
          status: event.status,
          ...(between?.status === "completed" && { label: "Latest event" }),
          href: tournamentPath(base.sportId, event.id),
          ...(event.status === "completed" && { winner: event.champion, runnerUp: event.runnerUp }),
          ...faces,
        }
      : undefined,
    matches: [],
    bracket,
    tables: [
      {
        id: data.tour,
        label: "Rankings",
        rows: data.rankings.slice(0, CARD_ROWS).map(
          (p): DashboardTableRow => ({
            position: p.position,
            name: p.shortName,
            image: p.photoUrl ? { url: p.photoUrl, kind: "photo" } : undefined,
            flagEmoji: p.flagEmoji,
            value: p.points.toLocaleString("en-US"),
          })
        ),
      },
    ].filter((t) => t.rows.length > 0),
  };
}
