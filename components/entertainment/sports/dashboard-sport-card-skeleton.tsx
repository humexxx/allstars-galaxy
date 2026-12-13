import { Card, CardAction, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import {
  SPORT_CARD_HEADER,
  SPORT_CARD_ROWS,
  SPORT_CARD_SECTION,
} from "./shared/dashboard-card-rows";

/**
 * A sport card's stand-in, cut into the same four rows (header, lead box,
 * match list, tables), so a pair of them takes the row tracks a pair of cards
 * will. The rows are typical heights — each sport fills them differently, the
 * cards measured 642–698px — close enough that the cards land without the
 * 400px drop a generic two-tile skeleton made.
 */
export function DashboardSportCardSkeleton(): React.ReactElement {
  return (
    <Card className={SPORT_CARD_ROWS} aria-hidden="true" data-skeleton-wave>
      <CardHeader className={SPORT_CARD_HEADER}>
        <Skeleton className="h-6 w-32 sm:h-7" />
        {/* The competition picker's trigger, 2px taller than a text line. */}
        <Skeleton className="h-5.5 w-44" />
        <CardAction>
          <Skeleton className="h-9 w-20 sm:h-8" />
        </CardAction>
      </CardHeader>
      <div className={SPORT_CARD_SECTION}>
        {/* The lead box: a label over two sides, each a crest, a name and a score. */}
        <div className="flex h-30 flex-col justify-between rounded-lg border p-3">
          <Skeleton className="h-3.5 w-24" />
          {["w-28", "w-24"].map((width) => (
            <div key={width} className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className={cn("h-5", width)} />
              <Skeleton className="ml-auto h-5 w-8" />
            </div>
          ))}
        </div>
      </div>
      <div className={SPORT_CARD_SECTION}>
        <SkeletonList rows={6} />
      </div>
      <div className={SPORT_CARD_SECTION}>
        <SkeletonList rows={7} />
      </div>
    </Card>
  );
}

/** An eyebrow over rows of match lines or table rows. */
function SkeletonList({ rows }: { rows: number }): React.ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-3 w-16" />
      <div className="flex flex-col gap-1">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex h-6 items-center gap-2">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className={cn("h-4", i % 3 === 0 ? "w-32" : i % 3 === 1 ? "w-24" : "w-28")} />
            <Skeleton className="ml-auto h-4 w-10" />
          </div>
        ))}
      </div>
    </div>
  );
}
