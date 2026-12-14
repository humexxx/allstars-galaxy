import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { F1RacePage } from "@/components/entertainment/sports/f1-race-page";
import { ModuleMascot } from "@/components/portal/module-mascot";
import { requireModulePage } from "@/lib/services/module-access-service";
import { listUserFavoriteSportIds } from "@/lib/services/sports-service";
import { loadF1Race } from "@/lib/sports/detail";
import { f1RoundSchema } from "@/schemas/f1";
import type { F1Race } from "@/types/sports";

type Props = { params: Promise<{ round: string }>; searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // The same gate as the page: an account without Sports reads no feed for a title.
  await requireModulePage("sports");
  const round = f1RoundSchema.safeParse((await params).round);
  const detail = round.success ? await loadF1Race(round.data) : null;
  // No detail is the page's notFound(), which keeps this title: name the miss, not the sport.
  return { title: detail ? detail.race.name : "Not on this season's calendar" };
}

/** One race of the season, by its round: what "View details" and the tiles open. */
export default async function F1RaceRoute({ params, searchParams }: Props): Promise<React.ReactElement> {
  const ctx = await requireModulePage("sports");
  const round = f1RoundSchema.safeParse((await params).round);
  if (!round.success) notFound();
  const [detail, favorites, { tab }] = await Promise.all([
    loadF1Race(round.data),
    listUserFavoriteSportIds(ctx.effectiveUserId),
    searchParams,
  ]);
  if (!detail) notFound();
  return (
    <>
      {/* Keyed by tab: a link to another tab of this page opens it. */}
      <F1RacePage
        key={tab ?? ""}
        race={detail.race}
        season={detail.data.season}
        drivers={detail.data.drivers}
        classification={detail.classification}
        sessions={detail.sessions}
        current={detail.current}
        previous={neighbour(detail.data.races, detail.race.round - 1)}
        next={neighbour(detail.data.races, detail.race.round + 1)}
        favoriteSportIds={favorites}
        initialTab={tab}
      />
      <Suspense fallback={null}>
        <ModuleMascot variant="sports" sport="f1" />
      </Suspense>
    </>
  );
}

/** Just the round and the name: all the arrows beside the title need of a race. */
function neighbour(races: F1Race[], round: number): Pick<F1Race, "round" | "name"> | undefined {
  const race = races.find((r) => r.round === round);
  return race && { round: race.round, name: race.name };
}
