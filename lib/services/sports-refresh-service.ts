import "server-only";

import { F1_DATA } from "@/lib/data/sports/f1";
import { getFootballLeague } from "@/lib/data/sports/football";
import { LOL_DATA } from "@/lib/data/sports/lol";
import { MLB_DATA } from "@/lib/data/sports/mlb";
import { NBA_DATA } from "@/lib/data/sports/nba";
import { NFL_DATA } from "@/lib/data/sports/nfl";
import { NHL_DATA } from "@/lib/data/sports/nhl";
import { PADEL_DATA } from "@/lib/data/sports/padel";
import { SURF_DATA } from "@/lib/data/sports/surf";
import { TENNIS_DATA } from "@/lib/data/sports/tennis";

import { getNbaData } from "./balldontlie-nba-service";
import { ESPN_FOOTBALL_LEAGUES } from "./espn-football-service";
import { getMlbData } from "./espn-mlb-service";
import { getNflData } from "./espn-nfl-service";
import { getNhlData } from "./espn-nhl-service";
import { getTennisData } from "./espn-tennis-service";
import { getFootballCompetition } from "./football-service";
import { getF1Data } from "./jolpica-f1-service";
import { getLolData } from "./lolesports-service";
import { getPadelData } from "./padel-api-service";
import { getSurfData } from "./wsl-surf-service";

export type SportsRefresh = {
  /** Feeds read. */
  read: number;
  /** Feeds that answered with their sample: the provider failed and nothing was cached. */
  sample: string[];
};

/**
 * Read every sports feed once, so each cache entry is asked to refresh.
 *
 * A feed refreshes when somebody opens a page that reads it and its entry is
 * older than its window (five minutes for most). A sport nobody opened for a
 * week sat a week old, and its first reader got that before the refresh
 * landed: the day after a season turned, last season. Read daily, no entry is
 * more than a day behind.
 *
 * The football-data leagues are left to their readers: ten requests a minute
 * is its whole allowance, and seven competitions at two requests each is more.
 * The default competition and ESPN's, which cost it nothing, are read.
 */
export async function refreshSportsFeeds(): Promise<SportsRefresh> {
  const feeds: Array<[name: string, read: () => Promise<unknown>, sample: unknown]> = [
    ["f1", () => getF1Data(), F1_DATA],
    ["nba", getNbaData, NBA_DATA],
    ["nfl", getNflData, NFL_DATA],
    ["mlb", getMlbData, MLB_DATA],
    ["nhl", getNhlData, NHL_DATA],
    ["lol", getLolData, LOL_DATA],
    ["tennis", getTennisData, TENNIS_DATA],
    ["padel", getPadelData, PADEL_DATA],
    ["surf", getSurfData, SURF_DATA],
    ["football:uefa-champions-league", () => getFootballCompetition("uefa-champions-league"), getFootballLeague("uefa-champions-league")],
    ...ESPN_FOOTBALL_LEAGUES.map(
      ({ id }): [string, () => Promise<unknown>, unknown] => [`football:${id}`, () => getFootballCompetition(id), getFootballLeague(id)]
    ),
  ];
  const results = await Promise.allSettled(feeds.map(([, read]) => read()));
  const sample = feeds.flatMap(([name, , fixture], i) => {
    const result = results[i];
    return result.status === "rejected" || result.value === fixture ? [name] : [];
  });
  return { read: feeds.length, sample };
}
