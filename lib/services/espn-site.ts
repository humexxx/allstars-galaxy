import "server-only";

import { espnImage } from "@/lib/sports/espn-images";
import type { Team } from "@/types/sports";

import { cachedFeed, upstreamSignal } from "./upstream";

/**
 * ESPN's site API — the teams list and the standings — as the US leagues read
 * it. Each sport keeps its own divisions and table order; what is here is the
 * raw shape and the reads they share.
 */

export type EspnTeam = {
  abbreviation?: string;
  displayName?: string;
  shortDisplayName?: string;
  color?: string;
  /** The scoreboard's logo. */
  logo?: string;
  /** The default logo first; `rel` names its variant ("scoreboard", "dark"). */
  logos?: Array<{ href?: string; rel?: string[] }>;
};

export type EspnTeams = {
  sports?: Array<{ leagues?: Array<{ teams?: Array<{ team?: EspnTeam }> }> }>;
};

export type EspnStandingEntry = {
  team?: EspnTeam;
  stats?: Array<{ name?: string; type?: string; displayValue?: string; value?: number | null }>;
};

/** Generic over the entry: F1's tables list drivers and constructors, not teams. */
export type EspnStandingsGroup<E = EspnStandingEntry> = {
  abbreviation?: string;
  /** "Driver Standings", "Eastern Conference". */
  name?: string;
  standings?: { season?: number; entries?: E[] };
  children?: EspnStandingsGroup<E>[];
};

export type EspnStandings<E = EspnStandingEntry> = { children?: EspnStandingsGroup<E>[] };

export async function fetchEspnJson<T>(label: string, url: string): Promise<T> {
  const res = await fetch(url, { signal: upstreamSignal() });
  if (!res.ok) throw new Error(`${label} ${res.status} on ${url}`);
  return (await res.json()) as T;
}

/** A team's colour, or white for a club whose logo is drawn in that very colour and would vanish on it. */
export function teamColour(
  code: string,
  color: string | undefined,
  logoOnWhite: ReadonlySet<string>
): string | undefined {
  if (logoOnWhite.has(code)) return "#FFFFFF";
  return color ? `#${color.replace(/^#/, "")}` : undefined;
}

export type EspnTeamOptions = {
  /** Which of the team's logos; the default one otherwise. */
  logo?: (t: EspnTeam) => string | undefined;
  /** The team's colour from its code and ESPN's; ESPN's own otherwise. */
  colour?: (code: string, color: string | undefined) => string | undefined;
  /** Where ESPN's abbreviation is not the one the app keys the team by. */
  alias?: Readonly<Record<string, string>>;
};

const NO_LOGO_ON_WHITE: ReadonlySet<string> = new Set();

/** A club from the teams list or the table; nobody for an undecided playoff slot ("TBD"). */
export function espnTeamFrom(t: EspnTeam | undefined, options: EspnTeamOptions = {}): Team | null {
  const raw = t?.abbreviation;
  if (!raw || raw === "TBD") return null;
  const code = options.alias?.[raw] ?? raw;
  return {
    id: code.toLowerCase(),
    name: t.displayName ?? code,
    shortName: t.shortDisplayName ?? t.displayName ?? code,
    code,
    logoUrl: espnImage(options.logo ? options.logo(t) : t.logos?.[0]?.href),
    primaryColor: options.colour ? options.colour(code, t.color) : teamColour(code, t.color, NO_LOGO_ON_WHITE),
  };
}

export function teamsListFrom(json: EspnTeams, teamFrom: (t: EspnTeam | undefined) => Team | null): Team[] {
  return (json.sports ?? [])
    .flatMap((s) => s.leagues ?? [])
    .flatMap((l) => l.teams ?? [])
    .map((t) => teamFrom(t.team))
    .filter((t): t is Team => t !== null);
}

type EspnStat = NonNullable<EspnStandingEntry["stats"]>[number];

function statReading(found: EspnStat | undefined): { value: number; display: string } | null {
  if (!found) return null;
  const display = found.displayValue ?? "";
  // The leader's games behind reads "-": its value is the number.
  const value = typeof found.value === "number" ? found.value : Number(display);
  return { value: Number.isFinite(value) ? value : 0, display };
}

/** A standings stat by name; null when the entry has none. */
export function standingStat(entry: EspnStandingEntry, name: string): { value: number; display: string } | null {
  return statReading(entry.stats?.find((s) => s.name === name));
}

/** A stat by name, or else by type: the NBA files its last ten games under the type "lasttengames". */
export function standingStatOrType(entry: EspnStandingEntry, key: string): { value: number; display: string } | null {
  return standingStat(entry, key) ?? statReading(entry.stats?.find((s) => s.type === key));
}

export function standingValue(entry: EspnStandingEntry, name: string): number {
  return standingStat(entry, name)?.value ?? 0;
}

type EspnSeasonBoard = { leagues?: Array<{ season?: { year?: number; startDate?: string } }> };

async function fetchSeasonStart(sport: string, league: string): Promise<string | null> {
  const board = await fetchEspnJson<EspnSeasonBoard>(
    `espn ${league} season`,
    `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard?limit=1`
  );
  return board.leagues?.[0]?.season?.startDate ?? null;
}

/**
 * The day ESPN's season for a league starts, preseason included: the one
 * being played, or once that is over the next. Only a start still ahead says
 * anything, which is for the reader of it to check against its own clock.
 * A day's cache: the date is set months before.
 */
export const getEspnSeasonStart = cachedFeed(
  "espn season start",
  fetchSeasonStart,
  (): string | null => null,
  ["espn:season-start"],
  { revalidate: 86_400 }
);
