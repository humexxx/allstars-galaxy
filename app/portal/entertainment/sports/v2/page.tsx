import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Star } from "lucide-react";

import { Heading, Text } from "@/components/ui/typography";
import { SPORTS } from "@/lib/data/sports/registry";
import { requireModulePage } from "@/lib/services/module-access-service";
import { listUserFavoriteSportIds } from "@/lib/services/sports-service";
import { isTeamSport } from "@/lib/sports/arena";
import { arenaSportPath, sportPath } from "@/lib/sports/paths";

export const metadata: Metadata = { title: "Sports", description: "Every sport you follow, one tap away." };

const WHAT: Record<"team" | "solo", string> = {
  team: "Matches · Table · Teams · Squads · Videos",
  solo: "Calendar · Rankings · Draws · News",
};

/**
 * Where Sports starts: every sport as a tile to tap, favourites first. No
 * provider is asked for anything here; a sport's feed is read when it is
 * opened.
 */
export default async function ArenaHomePage(): Promise<React.ReactElement> {
  const ctx = await requireModulePage("sports");
  const favorites = await listUserFavoriteSportIds(ctx.effectiveUserId);
  const ordered = [...SPORTS].sort(
    (a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id))
  );
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Heading level="title" as="h1">
          Sports
        </Heading>
        <Text className="text-muted-foreground">Pick a sport. Your favourites come first.</Text>
      </header>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {ordered.map((sport) => {
          const team = isTeamSport(sport.id);
          return (
            <li key={sport.id}>
              <Link
                href={team ? arenaSportPath(sport.id) : sportPath(sport.id)}
                className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 outline-none transition-colors hover:bg-muted/40 hover:ring-1 hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex items-start justify-between">
                  <span aria-hidden className="text-3xl leading-none">
                    {sport.emoji}
                  </span>
                  {favorites.includes(sport.id) && (
                    <Star aria-label="Favourite" className="size-4 fill-current text-warning" />
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-medium">{sport.label}</span>
                  <Text className="text-xs text-muted-foreground">{WHAT[team ? "team" : "solo"]}</Text>
                </div>
                <span className="mt-auto flex items-center gap-1 text-xs text-muted-foreground">
                  {team ? "Open" : "Open (current design)"}
                  <ArrowRight aria-hidden className="size-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
