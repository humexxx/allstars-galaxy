"use client";

import { startTransition, useOptimistic, useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { SPORTS } from "@/lib/data/sports/registry";
import { cn } from "@/lib/utils";
import type { SportId } from "@/types/sports";

import { setSportFavoriteAction } from "@/app/actions/sports";

/**
 * What following a sport gets you. The row used to repeat the sport's short
 * label under its name — "Football / Football", "NBA / NBA" — which said
 * nothing twice.
 */
const COVERAGE: Record<SportId, string> = {
  football: "Champions League, Premier League, La Liga, Serie A and the World Cup",
  padel: "Premier Padel rankings and tournaments",
  f1: "Drivers, constructors, races and news",
  nba: "Scores and conference standings",
  tennis: "ATP and WTA rankings and draws",
  nfl: "Scores, standings and playoffs",
  mlb: "Scores, standings and the postseason",
  nhl: "Scores, standings and the playoffs",
  surf: "The Championship Tour: its events, heats and rankings",
  lol: "LEC, LCS, LCK, LPL, LCP and CBLOL",
};

type ManageFavoritesSheetProps = {
  favoriteSportIds: SportId[];
  /**
   * `icon`: a round star button with the count on its corner, beside the
   * hub's sport picker. `button` spells out "Manage favorites".
   */
  trigger?: "button" | "icon";
};

export function ManageFavoritesSheet({
  favoriteSportIds,
  trigger = "button",
}: ManageFavoritesSheetProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  // The server's list, with the toggles still in flight laid over it. Not a
  // copy kept in state: a copy missed every change made elsewhere — the
  // assistant, another tab — and the star went on counting the old list.
  const [optimisticIds, toggleOptimistic] = useOptimistic(
    favoriteSportIds,
    (ids: SportId[], { sportId, next }: { sportId: SportId; next: boolean }) =>
      next ? [...new Set([...ids, sportId])] : ids.filter((id) => id !== sportId)
  );
  const selected = new Set(optimisticIds);
  // One in-flight flag PER sport — a single slot meant toggling A then B
  // quickly let A's completion clear B's spinner (and re-enable B's switch)
  // while B's action was still running.
  const [pending, setPending] = useState<Set<SportId>>(() => new Set());

  const count = selected.size;

  async function handleToggle(sportId: SportId, next: boolean): Promise<void> {
    // A second toggle while the first is in flight is ignored rather than
    // blocked with `disabled`, which would drop keyboard focus off the switch.
    if (pending.has(sportId)) return;
    setPending((prev) => new Set(prev).add(sportId));
    // The chip flips at once; when the transition ends it shows the server's
    // list again — the revalidated one on success, the unchanged one on failure.
    await new Promise<void>((resolve) =>
      startTransition(async () => {
        toggleOptimistic({ sportId, next });
        // A rejection (network) must still clear the spinner and roll back.
        const result = await setSportFavoriteAction({ sportId, isFavorite: next }).catch(
          () => ({ success: false as const, error: "Failed to update favorites" })
        );
        if (!result.success) toast.error(result.error);
        resolve();
      })
    );
    setPending((prev) => {
      const copy = new Set(prev);
      copy.delete(sportId);
      return copy;
    });
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {trigger === "icon" ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                className="relative rounded-full"
                aria-label={count > 0 ? `Manage favorites (${count})` : "Manage favorites"}
              >
                <Star />
                {count > 0 && (
                  <Badge
                    aria-hidden
                    className="pointer-events-none absolute -top-1.5 -right-1.5 h-4 min-w-4 bg-foreground px-1 text-2xs text-background tabular-nums"
                  >
                    {count}
                  </Badge>
                )}
              </Button>
            </SheetTrigger>
          </TooltipTrigger>
          <TooltipContent>Manage favorites</TooltipContent>
        </Tooltip>
      ) : (
        <SheetTrigger asChild>
          <Button variant="outline" size="sm">
            <Star />
            Manage favorites
            {count > 0 && (
              <Badge variant="info" className="text-foreground tabular-nums">
                {count}
              </Badge>
            )}
          </Button>
        </SheetTrigger>
      )}
      {/* The base width is `data-[side=right]:w-3/4`; a bare `w-full` loses to it. */}
      <SheetContent side="right" className="flex flex-col gap-0 data-[side=right]:w-full">
        <SheetHeader>
          <SheetTitle>Favorite sports</SheetTitle>
          <SheetDescription>
            Pick the sports you want to follow. Favorites surface as highlights
            on your dashboard and get a star on the Sports hub.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <ul className="divide-y divide-border rounded-lg border">
            {SPORTS.map((sport) => {
              const isOn = selected.has(sport.id);
              const isPending = pending.has(sport.id);
              return (
                <li key={sport.id}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-center gap-3 px-3 py-3 transition-colors",
                      isOn && "bg-primary/5"
                    )}
                  >
                    <span
                      aria-hidden
                      className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-xl"
                    >
                      {sport.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Text as="div" weight="medium">
                        {sport.label}
                      </Text>
                      <Text variant="small" as="div">
                        {COVERAGE[sport.id]}
                      </Text>
                    </div>
                    <div className="flex items-center gap-2">
                      {isPending && <Spinner className="size-3.5 text-muted-foreground" />}
                      <Switch
                        checked={isOn}
                        aria-disabled={isPending}
                        aria-busy={isPending}
                        onCheckedChange={(value) => handleToggle(sport.id, value)}
                        aria-label={`Toggle ${sport.label} as favorite`}
                      />
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>

          {count === 0 && (
            <Text variant="small" className="mt-4 text-center">
              Toggle any sport on to start tracking it.
            </Text>
          )}
        </div>

        <SheetFooter>
          <Button onClick={() => setOpen(false)}>Done</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
