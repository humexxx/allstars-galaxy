import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { ArenaNews } from "@/components/entertainment/sports/arena/arena-news";
import { LeagueTables } from "@/components/entertainment/sports/arena/league-tables";
import { MatchList } from "@/components/entertainment/sports/arena/match-list";
import { SectionNav, type Section } from "@/components/entertainment/sports/arena/section-nav";
import { Squad } from "@/components/entertainment/sports/arena/squad";
import { TeamBadge } from "@/components/entertainment/sports/shared/team-badge";
import { Button } from "@/components/ui/button";
import { Heading, Text } from "@/components/ui/typography";
import { getTeamRoster } from "@/lib/services/espn-roster-service";
import { getFootballClubMatches } from "@/lib/services/football-service";
import { requireModulePage } from "@/lib/services/module-access-service";
import { arenaLeague, isTeamSport, matchesOf, newsAbout, standingOf } from "@/lib/sports/arena";
import { loadSport } from "@/lib/sports/load";
import { arenaSportPath, arenaTeamPath } from "@/lib/sports/paths";
import { isSportId } from "@/lib/sports/payload";

type Props = {
  params: Promise<{ sport: string; teamId: string }>;
  searchParams: Promise<{ league?: string; view?: string }>;
};

const TEAM_VIEWS = ["matches", "squad", "table", "news"] as const;
type TeamView = (typeof TEAM_VIEWS)[number];
const LABEL: Record<TeamView, string> = { matches: "Matches", squad: "Squad", table: "Table", news: "News" };

const ordinal = (n: number): string => {
  const tail = n % 100;
  const suffix = tail >= 11 && tail <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
};

export const metadata: Metadata = { title: "Team · Sports" };

/**
 * A team's own page: its games in every competition the app covers, its
 * squad, where it stands and what is written about it. The squad is read
 * only when its section is open.
 */
export default async function ArenaTeamPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  await requireModulePage("sports");
  const [{ sport, teamId: rawTeamId }, { league: leagueParam, view: viewParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (!isSportId(sport) || !isTeamSport(sport)) notFound();
  const teamId = decodeURIComponent(rawTeamId);

  const payload = await loadSport(sport, { league: leagueParam });
  const league = arenaLeague(payload, leagueParam);
  const team = league?.teams.find((t) => t.id === teamId);
  if (!league || !team) notFound();

  const stories = newsAbout(league.news, team);
  const standing = standingOf(league.tables, team.id);
  const views = TEAM_VIEWS.filter(
    (v) =>
      (v !== "table" || standing !== null) &&
      (v !== "news" || stories.length > 0) &&
      // Nobody we read publishes an esports team's players.
      (v !== "squad" || sport !== "lol")
  );
  const view: TeamView = views.find((v) => v === viewParam) ?? "matches";
  const at = { league: league.league };
  const sections: Section[] = views.map((id) => ({
    id,
    label: LABEL[id],
    icon: id,
    href: arenaTeamPath(sport, team.id, { ...at, view: id }),
  }));
  const teamHref = (id: string): string => arenaTeamPath(sport, id, at);
  const teamPaths = Object.fromEntries(league.teams.map((t) => [t.id, teamHref(t.id)]));

  // A football club's games in its other competitions come with its page.
  const clubs =
    view === "matches" && payload.sport === "football" && !payload.sample
      ? await getFootballClubMatches(payload.league, [team.id])
      : null;
  const roster = view === "squad" ? await getTeamRoster(sport, team, league.league) : null;

  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-0">
      <header className="flex flex-col gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 self-start">
          <Link href={arenaSportPath(sport, { ...at, view: "teams" })}>
            <ChevronLeft aria-hidden />
            {league.title}
          </Link>
        </Button>
        <div className="flex items-center gap-4">
          <TeamBadge team={team} size="lg" className="size-14" />
          <div className="flex min-w-0 flex-col gap-1">
            <Heading level="title" as="h1" className="truncate">
              {team.name}
            </Heading>
            <Text className="text-muted-foreground">
              {standing
                ? `${ordinal(standing.row.position)}${standing.table.label ? ` in the ${standing.table.label}` : ` in ${league.title}`}`
                : league.title}
            </Text>
          </div>
        </div>
      </header>
      <SectionNav sections={sections} current={view} label={`${team.name} sections`} />
      {view === "matches" && (
        <MatchList
          matches={clubs ? clubs.matches : matchesOf(league.matches, team.id)}
          teams={clubs ? clubs.teams : league.teams}
          teamPaths={teamPaths}
          highlights={league.highlights}
          emptyTitle="No games for this team yet"
        />
      )}
      {view === "squad" && <Squad roster={roster} />}
      {view === "table" && standing && (
        <LeagueTables tables={[standing.table]} teams={league.teams} teamHref={teamHref} highlightTeamId={team.id} />
      )}
      {view === "news" && <ArenaNews stories={stories} />}
    </div>
  );
}
