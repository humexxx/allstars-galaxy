import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors `RoadPathDetail` under its `PageHeader` (with the back link): two figures, then the calendar. */
export function RoadPathDetailSkeleton() {
  return (
    <>
      <div className="max-md:hidden">
        <PageHeaderSkeleton back descriptionWidth="w-64" />
      </div>
      <div className="@container" aria-hidden="true">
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
            <Skeleton className="h-72 w-full" />
          </CardContent>
        </Card>
      </div>
      </div>
    </>
  );
}
