import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Info } from "lucide-react";

import { ArenaBracket } from "@/components/entertainment/sports/arena/arena-bracket";
import { ArenaHeader } from "@/components/entertainment/sports/arena/arena-header";
import { ArenaNews } from "@/components/entertainment/sports/arena/arena-news";
import { LeagueTables } from "@/components/entertainment/sports/arena/league-tables";
import { MatchList } from "@/components/entertainment/sports/arena/match-list";
import { SectionNav, type Section } from "@/components/entertainment/sports/arena/section-nav";
import { TeamsGrid } from "@/components/entertainment/sports/arena/teams-grid";
import { VideoList } from "@/components/entertainment/sports/arena/video-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SPORTS_BY_ID } from "@/lib/data/sports/registry";
import { requireModulePage } from "@/lib/services/module-access-service";
import { ARENA_VIEW_LABEL, arenaLeague, arenaViewFrom, arenaViews, isTeamSport } from "@/lib/sports/arena";
import { loadSport } from "@/lib/sports/load";
import { arenaSportPath, arenaTeamPath, sportPath } from "@/lib/sports/paths";
import { isSportId } from "@/lib/sports/payload";

type Props = {
  params: Promise<{ sport: string }>;
  searchParams: Promise<{ league?: string; view?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sport } = await params;
  const meta = isSportId(sport) ? SPORTS_BY_ID.get(sport) : undefined;
  return { title: meta ? `${meta.label} · Sports` : "Sports" };
}

/**
 * One competition of a team sport, a section at a time. The feed is the one
 * the current hub reads (`loadSport`, cached), so moving between sections
 * asks no provider for anything new.
 */
export default async function ArenaSportPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  await requireModulePage("sports");
  const [{ sport }, { league: leagueParam, view: viewParam }] = await Promise.all([params, searchParams]);
  if (!isSportId(sport)) notFound();
  // The sports played by individuals keep their current pages for now.
  if (!isTeamSport(sport)) redirect(sportPath(sport));

  const league = arenaLeague(await loadSport(sport, { league: leagueParam }));
  if (!league) notFound();
  const views = arenaViews(league);
  const view = arenaViewFrom(viewParam, views);
  const at = { league: league.league };
  const sections: Section[] = views.map((id) => ({
    id,
    label: ARENA_VIEW_LABEL[id],
    icon: id,
    href: arenaSportPath(sport, { ...at, view: id }),
  }));
  const teamHref = (teamId: string): string => arenaTeamPath(sport, teamId, at);
  const teamPaths = Object.fromEntries(league.teams.map((team) => [team.id, teamHref(team.id)]));

  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-0">
      <ArenaHeader
        sport={sport}
        title={league.title}
        subtitle={league.subtitle}
        league={league.league}
        competitions={league.competitions}
      />
      {league.sample && (
        <Alert>
          <Info aria-hidden />
          <AlertTitle>Sample data</AlertTitle>
          <AlertDescription>The live feed has not answered yet, so these are example games.</AlertDescription>
        </Alert>
      )}
      <SectionNav sections={sections} current={view} label={`${league.title} sections`} />
      {view === "matches" && (
        <MatchList matches={league.matches} teams={league.teams} teamPaths={teamPaths} highlights={league.highlights} />
      )}
      {view === "table" && <LeagueTables tables={league.tables} teams={league.teams} teamHref={teamHref} />}
      {view === "bracket" && <ArenaBracket rounds={league.bracket} teams={league.teams} />}
      {view === "teams" && <TeamsGrid teams={league.teams} teamHref={teamHref} />}
      {view === "news" && <ArenaNews stories={league.news} />}
      {view === "videos" && league.highlights && (
        <VideoList matches={league.matches} teams={league.teams} highlights={league.highlights} />
      )}
    </div>
  );
}
