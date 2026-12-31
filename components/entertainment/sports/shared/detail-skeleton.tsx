import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { HeadingLine, ShellHeadSkeleton } from "../sports-navigation";

/**
 * A padel or tennis tournament's page while it loads (`loading.tsx`): laid
 * out as the page is, the sport's name row with the breadcrumb's longer
 * title and the tabs, then the Bracket it opens on: its rounds' chips and the
 * draw as a tree, each round half the one before — as many rounds as the
 * width shows, two on a phone, where the draw scrolls the rest in, joined by
 * their branches. A status for a screen reader beside it.
 */
export function TournamentPageSkeleton(): React.ReactElement {
  return (
    <>
      <span role="status" className="sr-only">
        Loading tournament…
      </span>
      <div className="@container flex flex-col" data-skeleton-wave>
        <ShellHeadSkeleton title="w-72" />
        <div className="flex flex-col gap-3 pt-6" aria-hidden="true">
          <Skeleton className="h-8 w-full max-w-md rounded-lg" />
          <Skeleton className="h-6 w-28 rounded-full" />
          <div className="grid grid-cols-2 gap-4 @3xl:grid-cols-4 @5xl:grid-cols-6">
            {DRAW_ROUNDS.map((ties, round) => (
              <div
                key={round}
                className={cn(
                  "flex flex-col gap-3",
                  round > 1 && "hidden @3xl:flex",
                  round > 3 && "@3xl:hidden @5xl:flex"
                )}
              >
                <Skeleton className="h-3 w-20" />
                <div className="flex flex-1 flex-col">
                  {ties > 1
                    ? Array.from({ length: ties / 2 }).map((_, pair) => (
                        <div key={pair} className="relative flex flex-1 flex-col">
                          <TieSlot />
                          <TieSlot />
                          <span
                            data-branch
                            className={cn(
                              "absolute inset-y-1/4 -right-2 w-2 rounded-r-sm border-y border-r border-border",
                              BRANCH_SHOWN[round]
                            )}
                          />
                          <span
                            data-branch
                            className={cn("absolute top-1/2 -right-4 h-px w-2 bg-border", BRANCH_SHOWN[round])}
                          />
                        </div>
                      ))
                    : (
                        <div className="relative flex flex-1 flex-col">
                          <TieSlot />
                          {round < DRAW_ROUNDS.length - 1 && (
                            <span
                              data-branch
                              className={cn("absolute top-1/2 -right-4 h-px w-4 bg-border", BRANCH_SHOWN[round])}
                            />
                          )}
                        </div>
                      )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Ties a round, opening round first: each half the one before, then the last rounds of one. */
const DRAW_ROUNDS = [8, 4, 2, 1, 1, 1];

/**
 * A round's branches out show only where the round they lead to does: two
 * rounds on a phone, four from `@3xl`, six from `@5xl`.
 */
const BRANCH_SHOWN = ["", "hidden @3xl:block", "hidden @3xl:block", "hidden @5xl:block", "hidden @5xl:block", "hidden"];

/**
 * One tie's place in its round. Every round shares the column's height and
 * splits it evenly, so a tie sits level with the middle of the two that feed
 * it and the branches between them meet.
 */
function TieSlot(): React.ReactElement {
  return (
    <div className="flex flex-1 items-center py-1.5">
      <Skeleton className="h-20 w-full rounded-lg" />
    </div>
  );
}

/**
 * A race's page while it loads (`loading.tsx`): laid out as the page is, F1's
 * name row with the breadcrumb's longer title and the tabs, then the
 * Overview it opens on: the circuit's card beside the podium, pole and
 * fastest lap and the weekend's timetable — a race run, as most pages opened
 * are. A status for a screen reader beside it.
 */
export function RacePageSkeleton(): React.ReactElement {
  return (
    <>
      <span role="status" className="sr-only">
        Loading race…
      </span>
      <div className="@container flex flex-col" data-skeleton-wave>
        <ShellHeadSkeleton title="w-72" />
        <div className="grid gap-6 pt-6 @4xl:grid-cols-2 @4xl:items-start" aria-hidden="true">
          <Card>
            <CardContent className="flex flex-col items-center gap-4">
              {/* The circuit as a track, a ring, not a block: what loads is a line. */}
              <div className="relative aspect-square max-h-44 w-full max-w-72 sm:max-h-none">
                <Skeleton className="absolute inset-4 rounded-full">
                  <span className="absolute inset-1.5 rounded-full bg-card" />
                </Skeleton>
              </div>
              <div className="flex flex-col items-center gap-2">
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-4 w-40" />
              </div>
            </CardContent>
          </Card>
          <div className="flex min-w-0 flex-col gap-6">
            <div className="flex flex-col gap-2">
              <HeadingLine className="w-16" />
              <div className="flex flex-col gap-1 rounded-xl bg-card p-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-13 w-full" />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <HeadingLine className="w-20" />
              <div className="flex flex-col rounded-xl bg-card px-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex h-10.5 items-center justify-between border-b last:border-b-0">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
