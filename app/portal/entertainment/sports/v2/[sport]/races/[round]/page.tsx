import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ArenaHeader } from "@/components/entertainment/sports/arena/arena-header";
import { RaceView } from "@/components/entertainment/sports/arena/race-view";
import { SectionNav } from "@/components/entertainment/sports/arena/section-nav";
import { requireModulePage } from "@/lib/services/module-access-service";
import { RACE_VIEW_LABEL, raceViewFrom, raceViews } from "@/lib/sports/arena-detail";
import { loadF1Race } from "@/lib/sports/detail";
import { arenaRacePath, arenaSportPath } from "@/lib/sports/paths";
import { f1RoundSchema } from "@/schemas/f1";
import type { F1Race } from "@/types/sports";

type Props = {
  params: Promise<{ sport: string; round: string }>;
  searchParams: Promise<{ view?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sport, round: raw } = await params;
  const round = sport === "f1" ? f1RoundSchema.safeParse(raw) : null;
  const detail = round?.success ? await loadF1Race(round.data) : null;
  return { title: detail ? detail.race.name : "Not on this season's calendar" };
}

function neighbour(races: F1Race[], round: number): { label: string; href: string } | undefined {
  const race = races.find((r) => r.round === round);
  return race && { label: race.name, href: arenaRacePath(race.round) };
}

/** One race of the season, a section at a time, read as the current race page reads it. */
export default async function ArenaRacePage({ params, searchParams }: Props): Promise<React.ReactElement> {
  await requireModulePage("sports");
  const [{ sport, round: raw }, { view: viewParam }] = await Promise.all([params, searchParams]);
  const round = sport === "f1" ? f1RoundSchema.safeParse(raw) : null;
  if (!round?.success) notFound();
  const detail = await loadF1Race(round.data);
  if (!detail) notFound();

  const { race, data } = detail;
  const views = raceViews(race, detail.sessions);
  const view = raceViewFrom(viewParam, views);
  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-0">
      <ArenaHeader
        sport="f1"
        title={race.name}
        subtitle={`Round ${race.round} · ${data.season} Season`}
        back={{ label: "Formula 1", href: arenaSportPath("f1") }}
        siblings={{ previous: neighbour(data.races, race.round - 1), next: neighbour(data.races, race.round + 1) }}
      />
      {views.length > 1 && (
        <SectionNav
          sections={views.map((id) => ({
            id,
            label: RACE_VIEW_LABEL[id],
            icon: id === "classification" ? "ranking" : id,
            href: arenaRacePath(race.round, id === "overview" ? undefined : id),
          }))}
          current={view}
          label={`${race.name} sections`}
        />
      )}
      <RaceView
        view={view}
        race={race}
        drivers={data.drivers}
        classification={detail.classification}
        sessions={detail.sessions}
        current={detail.current}
      />
    </div>
  );
}
