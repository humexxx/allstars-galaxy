import { f1Champions } from "@/lib/sports/f1-title";
import { justRunRace, leadRace, startsIn, weekendNow } from "@/lib/sports/f1-weekend";
import type { F1DashboardHighlight, F1Data } from "@/types/sports";

/**
 * The race the card leads with. One just run stays on the day it was run and
 * the next, on the reader's calendar, with its winner — a Sunday race until
 * Tuesday — and then the next one takes over; one on track comes first.
 */
export function f1Highlight(data: F1Data, now: number, timeZone = "UTC"): F1DashboardHighlight | null {
  const justRun = justRunRace(data.races, now, timeZone);
  // Between seasons the next thing to wait for is the opener, from the day
  // its date is published. The finale keeps its two days first.
  const opener = justRun ? undefined : data.nextSeason?.opener;
  const race = justRun ?? opener ?? leadRace(data.races);
  if (!race) return null;
  const { live, next } = race.status === "completed" ? {} : weekendNow(race, now);
  const upNext = data.nextSeason;
  return {
    season: opener && upNext ? upNext.season : data.season,
    race,
    liveSession: live,
    nextSession: next,
    nextSessionIn: next ? startsIn(next.startsAt, now) : undefined,
    champions: f1TitleHolders(data),
    upNext:
      upNext && !opener
        ? {
            season: upNext.season,
            calendarOut: upNext.rounds > 0,
            startsAt: upNext.opener?.startsAt ?? upNext.opener?.date,
          }
        : undefined,
  };
}

/**
 * Who holds both titles while no race can change it: after a season's last
 * round, and before the next one's first. During a season the standings say
 * it, so nothing here.
 */
function f1TitleHolders(data: F1Data): F1DashboardHighlight["champions"] {
  // Last season's tables stand until the provider counts the new one's first
  // race, hours after it: by then nobody is "between seasons" any more.
  const underWay = data.standingsSeason !== undefined && data.races.some((r) => r.status !== "upcoming");
  const between = data.nextSeason !== undefined || data.standingsSeason !== undefined;
  if (!between || underWay) return undefined;
  const { driver, constructorName } = f1Champions(data);
  const holder = data.drivers.find((d) => d.code === driver);
  if (!holder && !constructorName) return undefined;
  return {
    season: data.standingsSeason ?? data.season,
    // The code, as the race's winner is written: a name ran over the circuit on a phone.
    driver: holder?.code,
    team: holder?.team,
    constructorName,
  };
}
