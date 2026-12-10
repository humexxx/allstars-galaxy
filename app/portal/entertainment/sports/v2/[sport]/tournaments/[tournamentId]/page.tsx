import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ArenaHeader } from "@/components/entertainment/sports/arena/arena-header";
import { SectionNav } from "@/components/entertainment/sports/arena/section-nav";
import { TournamentView } from "@/components/entertainment/sports/arena/tournament-view";
import { SPORTS_BY_ID } from "@/lib/data/sports/registry";
import { requireModulePage } from "@/lib/services/module-access-service";
import { TOURNAMENT_VIEWS, tournamentViewFrom } from "@/lib/sports/arena-detail";
import { loadRacquetTournament } from "@/lib/sports/detail";
import { arenaSportPath, arenaTournamentPath } from "@/lib/sports/paths";
import { tourLine } from "@/lib/sports/racquet";
import type { RacquetSport } from "@/types/sports";

type Props = {
  params: Promise<{ sport: string; tournamentId: string }>;
  searchParams: Promise<{ view?: string }>;
};

function racquetSport(sport: string): RacquetSport | null {
  return sport === "tennis" || sport === "padel" ? sport : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sport, tournamentId } = await params;
  const tour = racquetSport(sport);
  const detail = tour ? await loadRacquetTournament(tour, tournamentId) : null;
  return { title: detail ? detail.tournament.name : "Not on this season's calendar" };
}

/** One padel or tennis tournament: its overview and its draw, each a section. */
export default async function ArenaTournamentPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  await requireModulePage("sports");
  const [{ sport, tournamentId }, { view: viewParam }] = await Promise.all([params, searchParams]);
  const tour = racquetSport(sport);
  if (!tour) notFound();
  const detail = await loadRacquetTournament(tour, tournamentId);
  if (!detail) notFound();

  const { tournament, draw } = detail;
  const view = tournamentViewFrom(viewParam, draw);
  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-0">
      <ArenaHeader
        sport={tour}
        title={tournament.name}
        subtitle={tourLine(tour, detail.season)}
        back={{ label: SPORTS_BY_ID.get(tour)?.label ?? tour, href: arenaSportPath(tour) }}
      />
      <SectionNav
        sections={TOURNAMENT_VIEWS.map((id) => ({
          id,
          label: id === "overview" ? "Overview" : "Bracket",
          icon: id,
          href: arenaTournamentPath(tour, tournament.id, id),
        }))}
        current={view}
        label={`${tournament.name} sections`}
      />
      <TournamentView view={view} sport={tour} tournament={tournament} draw={draw} today={detail.today} />
    </div>
  );
}
