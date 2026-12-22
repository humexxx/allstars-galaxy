import "server-only";

import { cache } from "react";
import { and, asc, eq, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { userSportsPreferences, userSportsTeamFilters } from "@/db/schema";
import { F1_DATA } from "@/lib/data/sports/f1";
import { SPORTS_BY_ID } from "@/lib/data/sports/registry";
import { getNbaData } from "@/lib/services/balldontlie-nba-service";
import { getMlbData } from "@/lib/services/espn-mlb-service";
import { getEspnSeasonStart } from "@/lib/services/espn-site";
import { getEspnNews } from "@/lib/services/espn-news-service";
import { getPadelNews } from "@/lib/services/premier-padel-news-service";
import { getSurfNews } from "@/lib/services/stab-surf-news-service";
import { getSurfData } from "@/lib/services/wsl-surf-service";
import { getNflData } from "@/lib/services/espn-nfl-service";
import { getNhlData } from "@/lib/services/espn-nhl-service";
import { FOOTBALL_COMPETITIONS, getFootballCompetition } from "@/lib/services/football-service";
import { getF1Data, getF1SeasonWinners } from "@/lib/services/jolpica-f1-service";
import { getLolNews } from "@/lib/services/lolesports-news-service";
import { getLolData } from "@/lib/services/lolesports-service";
import { getPadelData, getPadelDraw } from "@/lib/services/padel-api-service";
import { getTennisData, getTennisDraw } from "@/lib/services/espn-tennis-service";
import { f1Highlight } from "@/lib/sports/dashboard-cards/f1";
import { footballCard } from "@/lib/sports/dashboard-cards/football";
import { lolCard } from "@/lib/sports/dashboard-cards/lol";
import { leadDraw, racquetCard } from "@/lib/sports/dashboard-cards/racquet";
import type { CardBase, CardClock } from "@/lib/sports/dashboard-cards/shared";
import { surfCard } from "@/lib/sports/dashboard-cards/surf";
import { mlbCard, nbaCard, nflCard, nhlCard } from "@/lib/sports/dashboard-cards/us-leagues";
import type {
  DashboardSportCard,
  F1DashboardHighlight,
  FavoriteSport,
  FootballLeagueId,
  NewsStory,
  SportId,
  TeamFilterList,
  UserSportsPreference,
  UserSportsTeamFilter,
} from "@/types/sports";
import {
  FOOTBALL_COMPETITION_IDS,
  LOL_REGIONS,
} from "@/types/sports";

// ---------- Favourite CRUD ----------

export async function listUserSportsFavorites(
  userId: string
): Promise<UserSportsPreference[]> {
  return db
    .select()
    .from(userSportsPreferences)
    .where(eq(userSportsPreferences.userId, userId))
    .orderBy(asc(userSportsPreferences.createdAt));
}

/**
 * Request-cached: the dashboard's sport cards and its F1 card ask for the same
 * rows during one render.
 */
export const listUserFavoriteSports = cache(async function listUserFavoriteSports(
  userId: string
): Promise<FavoriteSport[]> {
  const rows = await listUserSportsFavorites(userId);
  return rows.map((row) => ({ sportId: row.sportId as SportId, competition: row.competition }));
});

export const listUserFavoriteSportIds = cache(async function listUserFavoriteSportIds(
  userId: string
): Promise<SportId[]> {
  const favorites = await listUserFavoriteSports(userId);
  return favorites.map((favorite) => favorite.sportId);
});

export async function setSportFavorite(
  userId: string,
  sportId: SportId,
  isFavorite: boolean
): Promise<void> {
  if (isFavorite) {
    await db
      .insert(userSportsPreferences)
      .values({ userId, sportId })
      .onConflictDoNothing({
        target: [userSportsPreferences.userId, userSportsPreferences.sportId],
      });
    return;
  }
  await db
    .delete(userSportsPreferences)
    .where(
      and(
        eq(userSportsPreferences.userId, userId),
        eq(userSportsPreferences.sportId, sportId)
      )
    );
}

/**
 * Sets the championship a favourite's dashboard card shows (null: the card's
 * own pick). Only the caller's own favourite row is touched; null when the
 * sport is not one of their favourites, since a card exists only for those.
 */
export async function setSportCompetition(
  userId: string,
  sportId: SportId,
  competition: string | null
): Promise<UserSportsPreference | null> {
  const [row] = await db
    .update(userSportsPreferences)
    .set({ competition })
    .where(
      and(
        eq(userSportsPreferences.userId, userId),
        eq(userSportsPreferences.sportId, sportId)
      )
    )
    .returning();
  return row ?? null;
}

// ---------- Team filters ----------

const sameList = (userId: string, list: TeamFilterList): SQL | undefined =>
  and(
    eq(userSportsTeamFilters.userId, userId),
    eq(userSportsTeamFilters.sportId, list.sportId),
    eq(userSportsTeamFilters.competition, list.competition)
  );

/** The teams the caller last narrowed this match list to; [] for every team. */
export async function getSportTeamFilter(
  userId: string,
  list: TeamFilterList
): Promise<string[]> {
  const [row] = await db
    .select({ teamIds: userSportsTeamFilters.teamIds })
    .from(userSportsTeamFilters)
    .where(sameList(userId, list))
    .limit(1);
  return row?.teamIds ?? [];
}

/**
 * Remembers the teams the caller narrowed a match list to, once each, in the
 * order picked. Every team (an empty list) deletes the row instead: no row
 * already means that. Null when there was nothing to keep.
 */
export async function setSportTeamFilter(
  userId: string,
  list: TeamFilterList,
  teamIds: readonly string[]
): Promise<UserSportsTeamFilter | null> {
  const unique = [...new Set(teamIds)];
  if (unique.length === 0) {
    await db.delete(userSportsTeamFilters).where(sameList(userId, list));
    return null;
  }
  const [row] = await db
    .insert(userSportsTeamFilters)
    .values({ userId, sportId: list.sportId, competition: list.competition, teamIds: unique })
    .onConflictDoUpdate({
      target: [
        userSportsTeamFilters.userId,
        userSportsTeamFilters.sportId,
        userSportsTeamFilters.competition,
      ],
      set: { teamIds: unique, updatedAt: new Date() },
    })
    .returning();
  return row ?? null;
}

// ---------- Dashboard cards ----------

/** Football's card with nothing chosen. */
const DEFAULT_FOOTBALL: FootballLeagueId = "uefa-champions-league";

/**
 * One favourite sport's dashboard card, read from the same cached feed as its
 * view, for the championship it is set to (`competition`, null for the
 * card's own pick).
 *
 * Null for F1, whose card also carries the news (`DashboardF1Card`), and for
 * anything without a card. Football reads the one league the card shows, so
 * the dashboard spends two of football-data's ten requests a minute, not
 * eight. A stored choice the sport no longer offers (a league dropped, a LoL
 * event over) falls back to the card's own pick rather than failing it.
 */
export async function getDashboardSportCard(
  sportId: SportId,
  competition: string | null = null,
  timeZone = "UTC"
): Promise<DashboardSportCard | null> {
  const meta = SPORTS_BY_ID.get(sportId);
  if (!meta) return null;
  const base: CardBase = { sportId, label: meta.label, emoji: meta.emoji };
  const clock: CardClock = { timeZone, now: Date.now() };

  switch (sportId) {
    case "football": {
      const id = oneOf(FOOTBALL_COMPETITION_IDS, competition) ?? DEFAULT_FOOTBALL;
      // Each competition from the feed that has it; the news is ESPN's, and
      // costs football-data nothing.
      const [data, news] = await Promise.all([getFootballCompetition(id), getEspnNews(id)]);
      return {
        ...footballCard(base, data, clock),
        news: cardNews(news),
        competitions: {
          value: id,
          options: FOOTBALL_COMPETITIONS.map((c) => ({ id: c.id, label: c.name })),
        },
      };
    }
    case "nba": {
      const [data, news] = await Promise.all([getNbaData(), getEspnNews("nba")]);
      return { ...nbaCard(base, data, clock), news: cardNews(news) };
    }
    case "nfl": {
      const [data, news] = await Promise.all([getNflData(), getEspnNews("nfl")]);
      return { ...(await withSeasonStart(nflCard(base, data, clock), "football", "nfl", clock)), news: cardNews(news) };
    }
    case "mlb": {
      const [data, news] = await Promise.all([getMlbData(), getEspnNews("mlb")]);
      return { ...(await withSeasonStart(mlbCard(base, data, clock), "baseball", "mlb", clock)), news: cardNews(news) };
    }
    case "nhl": {
      const [data, news] = await Promise.all([getNhlData(), getEspnNews("nhl")]);
      return { ...(await withSeasonStart(nhlCard(base, data, clock), "hockey", "nhl", clock)), news: cardNews(news) };
    }
    case "lol": {
      const [data, news] = await Promise.all([getLolData(), getLolNews()]);
      return { ...lolCard(base, data, oneOf(LOL_REGIONS, competition), clock), news: cardNews(news) };
    }
    case "tennis": {
      const [data, news] = await Promise.all([getTennisData(), getEspnNews("atp")]);
      const draw = await leadDraw(data.atp, clock, getTennisDraw);
      return { ...racquetCard({ ...base, sportId: "tennis" }, data.atp, "ATP", clock, draw), news: cardNews(news) };
    }
    case "padel": {
      const [data, news] = await Promise.all([getPadelData(), getPadelNews()]);
      const draw = await leadDraw(data.men, clock, getPadelDraw);
      return {
        ...racquetCard({ ...base, sportId: "padel" }, data.men, "Premier Padel", clock, draw),
        news: cardNews(news),
      };
    }
    case "surf": {
      const [data, news] = await Promise.all([getSurfData(), getSurfNews()]);
      return { ...surfCard(base, data, clock), news: cardNews(news) };
    }
    default:
      return null;
  }
}

/** How many stories a card's rail carries. */
const CARD_NEWS = 6;

/**
 * A card's latest news: its stories and recaps, newest first — a clip's page
 * is a video player, not something to read off a dashboard.
 */
function cardNews(stories: NewsStory[]): NewsStory[] {
  return stories.filter((s) => s.kind !== "video").slice(0, CARD_NEWS);
}

/** `value` when it is one of `choices`, else null. */
function oneOf<T extends string>(choices: readonly T[], value: string | null): T | null {
  return choices.find((choice) => choice === value) ?? null;
}

/**
 * F1's race for the card that owns it on the dashboard, with its weekend as
 * of this request. The feed is cached; which race leads and which session is
 * next are worked out here, every time, so they move on while the feed sits
 * in its cache.
 */
export async function getF1DashboardHighlight(
  now?: number,
  timeZone = "UTC"
): Promise<F1DashboardHighlight | null> {
  now ??= Date.now();
  // A season is a calendar year, so last season's winners can be asked for
  // alongside the feed rather than after it, which held the card for a
  // second timeout on a cold cache.
  const lastSeason = new Date(now).getUTCFullYear() - 1;
  const [data, winners] = await Promise.all([getF1Data(now), getF1SeasonWinners(lastSeason)]);
  const highlight = f1Highlight(data, now, timeZone);
  // The sample is not a season anybody raced, so nobody won there last year.
  if (!highlight || highlight.race.status === "completed" || data === F1_DATA) return highlight;
  // Only around the new year can the feed's season and the calendar's differ.
  const pastWinners =
    highlight.season - 1 === lastSeason ? winners : await getF1SeasonWinners(highlight.season - 1);
  const lastYear = pastWinners[highlight.race.circuitId];
  return lastYear ? { ...highlight, race: { ...highlight.race, lastYear } } : highlight;
}

/**
 * A league card with no game to lead with says when there will be one: the
 * day its next season opens, preseason included. Asked for only then, so a
 * card in season costs nothing more.
 */
async function withSeasonStart(
  card: DashboardSportCard,
  sport: string,
  league: string,
  clock: CardClock
): Promise<DashboardSportCard> {
  if (card.featured || card.note) return card;
  const startsAt = await getEspnSeasonStart(sport, league);
  if (!startsAt || new Date(startsAt).getTime() <= clock.now) return card;
  return { ...card, note: { title: "Next season", when: { label: "Starts", startsAt } } };
}
