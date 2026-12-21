import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors `RoadPathDetail` under its `PageHeader` (with the back link): two figures, then the calendar. */
export function RoadPathDetailSkeleton(): React.ReactElement {
  return (
    <>
      <div className="max-md:hidden">
        <PageHeaderSkeleton back descriptionWidth="w-64" />
      </div>
      <div className="@container" aria-hidden="true" data-skeleton-wave>
      <div className="flex flex-col gap-6 @4xl:grid @4xl:grid-cols-3 @4xl:items-start">
        <div className="grid grid-cols-2 gap-4 @4xl:order-last @4xl:grid-cols-1">
          {Array.from({ length: 2 }).map((_, i) => (
            <Card key={i} size="sm">
              <CardHeader>
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-7 w-20 sm:h-8" />
                <Skeleton className="h-4 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="@4xl:col-span-2">
          <CardHeader>
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-5 w-64" />
          </CardHeader>
          <CardContent>
            <HabitCalendarSkeleton />
          </CardContent>
        </Card>
      </div>
      </div>
    </>
  );
}

/**
 * `HabitCalendar` in its own shape: the month and its two arrows, the
 * weekday letters, five weeks of day squares at the grid's phone width, and
 * the month's two tallies, beside it where the card is wide enough.
 */
function HabitCalendarSkeleton(): React.ReactElement {
  return (
    <div className="@container">
      <div className="flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:gap-10">
        <div className="flex w-full max-w-sm flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-28" />
            <div className="flex items-center gap-1">
              <Skeleton className="size-8 rounded-md max-sm:size-9" />
              <Skeleton className="size-8 rounded-md max-sm:size-9" />
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="mx-auto h-3 w-2" />
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square rounded-md" />
            ))}
          </div>
        </div>
        <div className="flex gap-8">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-1">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-7 w-8" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
