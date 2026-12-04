import { Suspense } from "react";

import { listUserFavoriteSports } from "@/lib/services/sports-service";
import type { SportId } from "@/types/sports";

import { DashboardF1Card } from "./dashboard-f1-card";
import { DashboardSportCard } from "./dashboard-sport-card";
import { DashboardSportCardSkeleton } from "./dashboard-sport-card-skeleton";

/** The sports that have a dashboard card of their own. */
const CARD_SPORTS = new Set<SportId>(["football", "nba", "nfl", "mlb", "nhl", "lol", "tennis", "padel", "surf", "f1"]);

/**
 * One card per favourite sport, in the order they were picked, each on the
 * championship its favourite row is set to.
 *
 * Each sits in its own Suspense boundary: they wait on different providers,
 * and one slow feed should only hold up its own card. The cards are grid
 * items of the dashboard itself — Suspense and the fragment add no wrapper.
 */
export async function DashboardSportCards({ userId }: { userId: string }): Promise<React.ReactElement | null> {
  const favorites = (await listUserFavoriteSports(userId)).filter((f) => CARD_SPORTS.has(f.sportId));

  // No favourites, no card: an invitation to pick some only took up the
  // dashboard of somebody who does not follow sports. The Sports page is
  // where they are picked.
  if (favorites.length === 0) return null;

  return (
    <>
      {favorites.map(({ sportId, competition }) => (
        <Suspense
          key={sportId}
          // Four rows like the card it stands in for, or the cards after it
          // would take its rows (`dashboard-card-rows.ts`).
          fallback={<DashboardSportCardSkeleton />}
        >
          {sportId === "f1" ? (
            <DashboardF1Card userId={userId} />
          ) : (
            <DashboardSportCard sportId={sportId} competition={competition} />
          )}
        </Suspense>
      ))}
    </>
  );
}
