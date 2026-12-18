"use client"

import { useSearchParams } from "next/navigation"

import { RoadPathDetailSkeleton } from "@/components/productivity/road-paths/road-path-detail-skeleton"
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Mirrors the road-paths grid: header with one action, then the cards. An open
 * path (`?path=`) is this same route, so a reload of one gets the detail's
 * skeleton from the first paint instead of the grid's and then the detail's.
 */
export default function RoadPathsLoading() {
  const searchParams = useSearchParams()
  if (searchParams.has("path")) return <RoadPathDetailSkeleton />

  return (
    <>
      <PageHeaderSkeleton actions={1} description={false} actionsInThumbBar />
      <div className="@container" aria-hidden="true">
      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-5 w-full" />
            </CardHeader>
            {/* The days badge, where today stands, then the week's seven
                marks beside the streak, as the card stacks them. */}
            <CardContent className="mt-auto flex flex-col gap-3">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-5 w-32" />
              <div className="flex items-end justify-between gap-3 border-t pt-3">
                <div className="flex gap-1">
                  {Array.from({ length: 7 }).map((_, day) => (
                    <Skeleton key={day} className="size-6 rounded-full" />
                  ))}
                </div>
                <Skeleton className="h-10 w-14" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      </div>
    </>
  )
}
