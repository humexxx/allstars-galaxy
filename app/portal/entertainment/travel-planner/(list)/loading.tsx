import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * The trip list: the header with the List / Calendar switch and "New trip" on
 * its row, then the "Upcoming" title over a grid of cover cards — the silhouette
 * the page swaps into, each card down to its paid-so-far meter.
 */
export default function TravelPlannerLoading() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true" data-skeleton-wave>
      <PageHeaderSkeleton actions={2} description={false} />
      <div className="flex flex-col gap-3">
        <Skeleton className="my-1 h-4 w-20 sm:h-5" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="pt-0">
              <Skeleton className="aspect-video w-full rounded-none" />
              <CardContent className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-32" />
                {/* The paid-so-far footer: the meter over its two figures. */}
                <div className="mt-auto flex flex-col gap-1.5 border-t pt-3">
                  <Skeleton className="h-1 w-full rounded-full" />
                  <div className="flex justify-between gap-2">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
