import "server-only";

import { espnImage } from "@/lib/sports/espn-images";
import type { TeamSport } from "@/lib/sports/arena";
import { FOOTBALL_COMPETITION_IDS, type FootballLeagueId, type RosterPlayer, type Team, type TeamRoster } from "@/types/sports";

import { fetchEspnJson } from "./espn-site";
import { cachedFeed } from "./upstream";

const SITE_URL = "https://site.api.espn.com/apis/site/v2/sports";

/** A squad changes with a signing or an injury, not by the hour. */
const ROSTER_SECONDS = 6 * 3600;
/** Which clubs a league has changes once a season. */
const TEAMS_SECONDS = 24 * 3600;

const US_LEAGUE: Record<Exclude<TeamSport, "football" | "lol">, string> = {
  nba: "basketball/nba",
  nfl: "football/nfl",
  mlb: "baseball/mlb",
  nhl: "hockey/nhl",
};

const FOOTBALL_LEAGUE: Record<FootballLeagueId, string> = {
  "uefa-champions-league": "soccer/uefa.champions",
  "la-liga": "soccer/esp.1",
  "premier-league": "soccer/eng.1",
  "serie-a": "soccer/ita.1",
  "ligue-1": "soccer/fra.1",
  bundesliga: "soccer/ger.1",
  mls: "soccer/usa.1",
  "costa-rica": "soccer/crc.1",
  "concacaf-champions-cup": "soccer/concacaf.champions",
  "concacaf-central-american-cup": "soccer/concacaf.central.american.cup",
  "world-cup": "soccer/fifa.world",
};

type EspnAthlete = {
  id?: string;
  displayName?: string;
  fullName?: string;
  jersey?: string;
  age?: number;
  displayHeight?: string;
  citizenship?: string;
  headshot?: { href?: string };
  position?: { displayName?: string; name?: string; abbreviation?: string; parent?: { displayName?: string } };
};

type EspnRoster = {
  athletes?: Array<EspnAthlete | { position?: string; items?: EspnAthlete[] }>;
  coach?: Array<{ firstName?: string; lastName?: string }>;
};

type EspnTeamList = {
  sports?: Array<{
    leagues?: Array<{
      teams?: Array<{
        team?: { id?: string; abbreviation?: string; displayName?: string; shortDisplayName?: string; name?: string };
      }>;
    }>;
  }>;
};

type ListedTeam = { id: string; code: string; names: string[] };

/** "Atlético Madrid" and "Atletico de Madrid" as one: no accents, no filler, no punctuation. */
export function clubKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|afc|sc|ac|cd|ud|rcd|club|de|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The listed club a team is: by a shared name, then by one name holding the other, then by its code. */
export function listedTeamFor(team: Team, listed: readonly ListedTeam[]): ListedTeam | null {
  const wanted = [team.name, team.shortName].map(clubKey).filter(Boolean);
  const keyed = listed.map((entry) => ({ entry, keys: entry.names.map(clubKey).filter(Boolean) }));
  const same = keyed.find(({ keys }) => keys.some((key) => wanted.includes(key)));
  if (same) return same.entry;
  const within = keyed.find(({ keys }) =>
    keys.some((key) => wanted.some((w) => (key.length > 3 && w.includes(key)) || (w.length > 3 && key.includes(w))))
  );
  if (within) return within.entry;
  return listed.find((entry) => entry.code === team.code.toUpperCase()) ?? null;
}

function playerFrom(athlete: EspnAthlete): RosterPlayer | null {
  const name = athlete.displayName ?? athlete.fullName;
  if (!athlete.id || !name) return null;
  const headshot = espnImage(athlete.headshot?.href, 160);
  return {
    id: athlete.id,
    name,
    ...(athlete.jersey ? { jersey: athlete.jersey } : {}),
    ...(athlete.position?.displayName ? { position: athlete.position.displayName } : {}),
    ...(athlete.position?.abbreviation ? { positionCode: athlete.position.abbreviation } : {}),
    ...(athlete.age ? { age: athlete.age } : {}),
    ...(athlete.displayHeight ? { height: athlete.displayHeight } : {}),
    ...(athlete.citizenship ? { nationality: athlete.citizenship } : {}),
    ...(headshot ? { headshotUrl: headshot } : {}),
  };
}

const byJersey = (a: RosterPlayer, b: RosterPlayer): number =>
  (Number(a.jersey ?? 999) || 999) - (Number(b.jersey ?? 999) || 999) || a.name.localeCompare(b.name);

const titled = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * ESPN answers with the squad already in groups for some sports ("offense",
 * "defense") and as one flat list for others (football), which is grouped
 * here by each player's position.
 */
export function rosterFrom(json: EspnRoster): TeamRoster {
  const groups = new Map<string, RosterPlayer[]>();
  const add = (label: string, athlete: EspnAthlete): void => {
    const player = playerFrom(athlete);
    if (!player) return;
    groups.set(label, [...(groups.get(label) ?? []), player]);
  };
  for (const entry of json.athletes ?? []) {
    if ("items" in entry && Array.isArray(entry.items)) {
      const label = titled(typeof entry.position === "string" ? entry.position : "Squad");
      for (const athlete of entry.items) add(label, athlete);
    } else {
      const athlete = entry as EspnAthlete;
      add(athlete.position?.displayName ? `${athlete.position.displayName}s` : "Squad", athlete);
    }
  }
  // ESPN lists a football club's past managers beside the current one, in no
  // order that says which is which: a name is shown only when there is one.
  const coach = json.coach?.length === 1 ? json.coach[0] : undefined;
  const coachName = [coach?.firstName, coach?.lastName].filter(Boolean).join(" ");
  return {
    ...(coachName ? { coach: coachName } : {}),
    groups: [...groups].map(([label, players]) => ({ label, players: players.sort(byJersey) })),
  };
}

const listedTeams = cachedFeed(
  "espn teams",
  async (league: string): Promise<ListedTeam[]> => {
    const json = await fetchEspnJson<EspnTeamList>(`espn ${league} teams`, `${SITE_URL}/${league}/teams?limit=200`);
    return (json.sports ?? [])
      .flatMap((s) => s.leagues ?? [])
      .flatMap((l) => l.teams ?? [])
      .flatMap(({ team }) =>
        team?.id
          ? [
              {
                id: team.id,
                code: (team.abbreviation ?? "").toUpperCase(),
                names: [team.displayName, team.shortDisplayName, team.name].filter((n): n is string => !!n),
              },
            ]
          : []
      );
  },
  () => [],
  ["espn-team-list-v1"],
  { revalidate: TEAMS_SECONDS }
);

const rosterOf = cachedFeed(
  "espn roster",
  async (league: string, team: string): Promise<TeamRoster | null> =>
    rosterFrom(await fetchEspnJson<EspnRoster>(`espn ${league} roster`, `${SITE_URL}/${league}/teams/${team}/roster`)),
  () => null,
  ["espn-roster-v1"],
  { revalidate: ROSTER_SECONDS }
);

/**
 * A team's squad from ESPN's key-less site API, or null when ESPN does not
 * know the team. A US league's team is asked for by its abbreviation; a
 * football club is found by name in the league's list first, since the clubs
 * here carry another provider's ids. The two reads are cached apart and
 * joined here: an entry nested in another's callback never serves.
 */
export async function getTeamRoster(
  sport: TeamSport,
  team: Team,
  league?: string
): Promise<TeamRoster | null> {
  // ESPN follows no esports league.
  if (sport === "lol") return null;
  if (sport !== "football") {
    const roster = await rosterOf(US_LEAGUE[sport], team.code.toLowerCase());
    return roster && roster.groups.length > 0 ? roster : null;
  }
  const path = FOOTBALL_COMPETITION_IDS.includes(league as FootballLeagueId)
    ? FOOTBALL_LEAGUE[league as FootballLeagueId]
    : undefined;
  if (!path) return null;
  const listed = listedTeamFor(team, await listedTeams(path));
  if (!listed) return null;
  const roster = await rosterOf(path, listed.id);
  return roster && roster.groups.length > 0 ? roster : null;
}
