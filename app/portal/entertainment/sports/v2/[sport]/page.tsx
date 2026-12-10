import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Info } from "lucide-react";

import { ArenaBracket } from "@/components/entertainment/sports/arena/arena-bracket";
import { ArenaHeader } from "@/components/entertainment/sports/arena/arena-header";
import { EventList } from "@/components/entertainment/sports/arena/event-list";
import { RankingList } from "@/components/entertainment/sports/arena/ranking-list";
import { ArenaNews } from "@/components/entertainment/sports/arena/arena-news";
import { LeagueTables } from "@/components/entertainment/sports/arena/league-tables";
import { MatchList } from "@/components/entertainment/sports/arena/match-list";
import { SectionNav, type Section } from "@/components/entertainment/sports/arena/section-nav";
import { TeamsGrid } from "@/components/entertainment/sports/arena/teams-grid";
import { VideoList } from "@/components/entertainment/sports/arena/video-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SPORTS_BY_ID } from "@/lib/data/sports/registry";
import { requireModulePage } from "@/lib/services/module-access-service";
import { ARENA_VIEW_LABEL, arenaLeague, arenaViewFrom, arenaViews } from "@/lib/sports/arena";
import { soloSections, soloSport } from "@/lib/sports/arena-solo";
import { loadSport } from "@/lib/sports/load";
import { arenaSportPath, arenaTeamPath } from "@/lib/sports/paths";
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

  const payload = await loadSport(sport, { league: leagueParam });
  const sample = payload.sample ? (
    <Alert>
      <Info aria-hidden />
      <AlertTitle>Sample data</AlertTitle>
      <AlertDescription>The live feed has not answered yet, so this is example data.</AlertDescription>
    </Alert>
  ) : null;

  // A sport played by individuals: its calendar, its rankings, its news.
  const solo = soloSport(payload);
  if (solo) {
    const soloViews = soloSections(solo);
    const shown = soloViews.find((section) => section.id === viewParam) ?? soloViews[0];
    const ranking = solo.rankings.find((r) => r.id === shown?.id);
    return (
      <div className="flex flex-col gap-6 pb-20 md:pb-0">
        <ArenaHeader sport={sport} title={solo.title} subtitle={solo.subtitle} />
        {sample}
        <SectionNav
          sections={soloViews.map((section) => ({
            id: section.id,
            label: section.label,
            icon: section.kind === "ranking" && section.id === "constructors" ? "teams" : section.kind,
            href: arenaSportPath(sport, { view: section.id }),
          }))}
          current={shown?.id ?? ""}
          label={`${solo.title} sections`}
        />
        {shown?.kind === "events" && <EventList events={solo.events} label={solo.eventsLabel} />}
        {shown?.kind === "ranking" && ranking && <RankingList ranking={ranking} />}
        {shown?.kind === "news" && <ArenaNews stories={solo.news} />}
      </div>
    );
  }

  const league = arenaLeague(payload, leagueParam);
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
      {sample}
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
