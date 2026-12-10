import { isBracketDrawn } from "@/lib/sports/bracket";
import type { SportPayload } from "@/lib/sports/payload";
import {
  HIGHLIGHT_FOOTBALL_LEAGUES,
  type BracketRound,
  type HighlightSource,
  type Match,
  type NewsStory,
  type SportId,
  type Standing,
  type Team,
} from "@/types/sports";

/** The sports played by teams: the ones with a table and a team's own page. */
export const TEAM_SPORTS = ["football", "nba", "nfl", "mlb", "nhl", "lol"] as const satisfies readonly SportId[];
export type TeamSport = (typeof TEAM_SPORTS)[number];

export function isTeamSport(sport: SportId): sport is TeamSport {
  return (TEAM_SPORTS as readonly SportId[]).includes(sport);
}

export const ARENA_VIEWS = ["matches", "table", "bracket", "teams", "news", "videos"] as const;
export type ArenaView = (typeof ARENA_VIEWS)[number];

export const ARENA_VIEW_LABEL: Record<ArenaView, string> = {
  matches: "Matches",
  table: "Table",
  bracket: "Bracket",
  teams: "Teams",
  news: "News",
  videos: "Videos",
};

export type ArenaColumn = { label: string; title: string };
export type ArenaTableRow = { teamId: string; position: number; cells: string[] };
/** One table of a competition: a league's, a group's, a conference's. */
export type ArenaTable = { label: string | null; columns: ArenaColumn[]; rows: ArenaTableRow[] };

/** A team sport's competition, in one shape whatever its feed's. */
export type ArenaLeague = {
  sport: TeamSport;
  /** The competition on screen, where the sport has several: a football league, a LoL region. */
  league?: string;
  competitions?: ReadonlyArray<{ id: string; name: string }>;
  title: string;
  subtitle: string;
  teams: Team[];
  matches: Match[];
  tables: ArenaTable[];
  bracket: BracketRound[];
  news: NewsStory[];
  /** Where a finished game's clips are read from; null where ESPN cuts none. */
  highlights: HighlightSource | null;
  sample: boolean;
};

const col = (label: string, title: string): ArenaColumn => ({ label, title });
const pct = (value: number): string => value.toFixed(3).replace(/^0/, "");
const signed = (value: number): string => (value > 0 ? `+${value}` : String(value));
const behind = (value: number): string => (value === 0 ? "–" : String(value));
const titled = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

const FOOTBALL_COLUMNS = [
  col("P", "Played"),
  col("W", "Won"),
  col("D", "Drawn"),
  col("L", "Lost"),
  col("GD", "Goal difference"),
  col("Pts", "Points"),
];

function footballTable(label: string | null, standings: Standing[]): ArenaTable {
  return {
    label,
    columns: FOOTBALL_COLUMNS,
    rows: standings.map((s) => ({
      teamId: s.teamId,
      position: s.position,
      cells: [s.played, s.won, s.drawn, s.lost, signed(s.goalsFor - s.goalsAgainst), s.points].map(String),
    })),
  };
}

/** One table per value of `by` (a conference, a league), in the order given. */
function grouped<T extends { teamId: string; position: number }>(
  standings: T[],
  by: (row: T) => string,
  order: readonly string[],
  label: (group: string) => string,
  columns: ArenaColumn[],
  cells: (row: T) => string[]
): ArenaTable[] {
  return order
    .map((group) => ({
      label: label(group),
      columns,
      rows: standings
        .filter((row) => by(row) === group)
        .sort((a, b) => a.position - b.position)
        .map((row) => ({ teamId: row.teamId, position: row.position, cells: cells(row) })),
    }))
    .filter((table) => table.rows.length > 0);
}

/**
 * The payload of a team sport as one competition; null for a sport played by
 * individuals. `leagueId` picks among the competitions a payload carries
 * whole (LoL's regions); football's is already the one in the payload.
 */
export function arenaLeague(payload: SportPayload, leagueId?: string): ArenaLeague | null {
  const sample = payload.sample === true;
  switch (payload.sport) {
    case "football": {
      const { league, teams, matches, standings, groups, knockout } = payload.league;
      const highlight = HIGHLIGHT_FOOTBALL_LEAGUES.find((id) => id === league.id);
      return {
        sport: "football",
        league: league.id,
        competitions: payload.options,
        title: league.name,
        subtitle: `${league.region} · Season ${league.season}`,
        teams,
        matches,
        tables:
          groups && groups.length > 0
            ? groups.map((g) => footballTable(g.label, g.standings))
            : standings.length > 0
              ? [footballTable(null, standings)]
              : [],
        bracket: knockout ?? [],
        news: payload.news ?? [],
        highlights: highlight ? { sport: "football", league: highlight } : null,
        sample,
      };
    }
    case "nba": {
      const { data } = payload;
      return {
        sport: "nba",
        title: "NBA",
        subtitle: `Season ${data.season}`,
        teams: data.teams,
        matches: data.games,
        tables: grouped(
          data.standings,
          (s) => s.conference,
          ["east", "west"],
          (c) => `${titled(c)}ern Conference`,
          [col("W", "Won"), col("L", "Lost"), col("Pct", "Win percentage"), col("GB", "Games behind"), col("L10", "Last ten")],
          (s) => [String(s.won), String(s.lost), pct(s.winPct), behind(s.gamesBehind), s.last10]
        ),
        bracket: data.playoffs ?? [],
        news: payload.news ?? [],
        highlights: { sport: "nba" },
        sample,
      };
    }
    case "nfl": {
      const { data } = payload;
      return {
        sport: "nfl",
        title: "NFL",
        subtitle: `Season ${data.season}`,
        teams: data.teams,
        matches: data.games,
        tables: grouped(
          data.standings,
          (s) => s.conference,
          ["afc", "nfc"],
          (c) => c.toUpperCase(),
          [col("W", "Won"), col("L", "Lost"), col("T", "Tied"), col("Pct", "Win percentage"), col("Strk", "Streak")],
          (s) => [String(s.wins), String(s.losses), String(s.ties), pct(s.pct), s.streak]
        ),
        bracket: data.playoffs,
        news: payload.news ?? [],
        highlights: { sport: "nfl" },
        sample,
      };
    }
    case "mlb": {
      const { data } = payload;
      return {
        sport: "mlb",
        title: "MLB",
        subtitle: `Season ${data.season}`,
        teams: data.teams,
        matches: data.games,
        tables: grouped(
          data.standings,
          (s) => s.league,
          ["al", "nl"],
          (l) => (l === "al" ? "American League" : "National League"),
          [col("W", "Won"), col("L", "Lost"), col("Pct", "Win percentage"), col("GB", "Games behind"), col("Strk", "Streak")],
          (s) => [String(s.wins), String(s.losses), pct(s.pct), behind(s.gamesBehind), s.streak]
        ),
        bracket: data.playoffs,
        news: payload.news ?? [],
        highlights: { sport: "mlb" },
        sample,
      };
    }
    case "nhl": {
      const { data } = payload;
      return {
        sport: "nhl",
        title: "NHL",
        subtitle: `Season ${data.season}`,
        teams: data.teams,
        matches: data.games,
        tables: grouped(
          data.standings,
          (s) => s.conference,
          ["east", "west"],
          (c) => `${titled(c)}ern Conference`,
          [col("GP", "Games played"), col("W", "Won"), col("L", "Lost"), col("OTL", "Overtime losses"), col("Pts", "Points")],
          (s) => [s.gamesPlayed, s.wins, s.losses, s.otLosses, s.points].map(String)
        ),
        bracket: data.playoffs,
        news: payload.news ?? [],
        highlights: { sport: "nhl" },
        sample,
      };
    }
    case "lol": {
      const { splits } = payload.data;
      const split = splits.find((s) => s.region === leagueId) ?? splits[0];
      if (!split) return null;
      const groups = [...new Set(split.standings.map((s) => s.group ?? ""))];
      return {
        sport: "lol",
        league: split.region,
        competitions: splits.map((s) => ({ id: s.region, name: s.name })),
        title: split.name,
        subtitle: `League of Legends · ${split.season}`,
        teams: split.teams,
        matches: split.matches.map((m) => ({
          id: m.id,
          homeTeamId: m.homeTeamId,
          awayTeamId: m.awayTeamId,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          kickoff: m.date,
          status: m.status,
          stageLabel: [m.stageLabel, `Best of ${m.bestOf}`].filter(Boolean).join(" · "),
        })),
        tables: grouped(
          split.standings,
          (s) => s.group ?? "",
          groups,
          (g) => g,
          [col("W", "Won"), col("L", "Lost")],
          (s) => [String(s.wins), String(s.losses)]
        ).map((table) => ({ ...table, label: table.label || null })),
        bracket: split.playoffs ?? [],
        news: payload.news ?? [],
        highlights: null,
        sample,
      };
    }
    default:
      return null;
  }
}

/** The sections a competition has something to show in, in the order the bar lists them. */
export function arenaViews(league: ArenaLeague): ArenaView[] {
  return ARENA_VIEWS.filter((view) => {
    switch (view) {
      case "table":
        return league.tables.length > 0;
      case "bracket":
        return isBracketDrawn(league.bracket);
      case "news":
        return league.news.length > 0;
      case "videos":
        return league.highlights !== null && league.matches.some((m) => m.highlightsId);
      default:
        return true;
    }
  });
}

export function arenaViewFrom(value: string | undefined, views: readonly ArenaView[]): ArenaView {
  return views.find((view) => view === value) ?? views[0];
}

const FINISHED: ReadonlySet<Match["status"]> = new Set<Match["status"]>(["ft", "aet", "pen"]);

export function isFinished(match: Match): boolean {
  return FINISHED.has(match.status);
}

/** A team's games out of a list, soonest first. */
export function matchesOf(matches: readonly Match[], teamId: string): Match[] {
  return matches
    .filter((m) => m.homeTeamId === teamId || m.awayTeamId === teamId)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

/** Where a team stands: its row and the table it is in. */
export function standingOf(
  tables: readonly ArenaTable[],
  teamId: string
): { table: ArenaTable; row: ArenaTableRow } | null {
  for (const table of tables) {
    const row = table.rows.find((r) => r.teamId === teamId);
    if (row) return { table, row };
  }
  return null;
}

/** The stories that name a team: by what they are filed under, then by their headline. */
export function newsAbout(stories: readonly NewsStory[], team: Team): NewsStory[] {
  const names = [team.name, team.shortName].map((n) => n.toLowerCase()).filter((n) => n.length > 2);
  return stories.filter((story) => {
    const filed = story.about.map((a) => a.toLowerCase());
    const headline = story.headline.toLowerCase();
    return names.some((name) => filed.includes(name) || headline.includes(name));
  });
}
