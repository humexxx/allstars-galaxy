import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { TripHandOver } from "@/components/travel/assistant/trip-hand-over"

/**
 * A trip opens on a photo hero, not a `PageHeader`: the back link and view
 * switch above it (36 and 40px on a phone), the banner (full bleed on a
 * phone and as tall as its column of four actions makes it, 21/9 from `sm`),
 * then the itinerary beside the payments. A trip the assistant has just
 * created is already on screen as its preview: `TripHandOver` keeps it there.
 */
export default function TripDetailLoading() {
  return (
    <TripHandOver>
    <div className="flex flex-col gap-6" aria-hidden="true" data-skeleton-wave>
      <Skeleton className="h-9 w-24 max-md:hidden sm:h-8" />
      <Skeleton className="-mx-4 h-56 rounded-none sm:mx-0 sm:h-60 sm:rounded-xl lg:h-64" />
      <Skeleton className="-mb-3 h-10 w-18 sm:h-8 sm:w-38" />
      <div className="grid gap-6 md:grid-cols-[3fr_2fr] lg:grid-cols-[5fr_3fr]">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-28" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-24" />
            </CardHeader>
            {/* The paid figure with what it is against, the meter, and the line under it. */}
            <CardContent className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <Skeleton className="h-7 w-28 sm:h-8" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-1.5 w-full rounded-full" />
              <Skeleton className="h-4 w-40" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
    </TripHandOver>
  )
}
