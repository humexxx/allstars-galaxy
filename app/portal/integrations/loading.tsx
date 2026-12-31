import { PortalPageContainer } from "@/components/portal/page-container";
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the page: the search, the All / Yours switch and the suggest button, then the grid of cards. */
export default function IntegrationsLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <PageHeaderSkeleton descriptionWidth="w-96 max-w-full" />
      <div className="flex flex-col gap-4" aria-hidden="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-10 w-full sm:max-w-md" />
          <div className="flex flex-wrap items-center justify-between gap-3 sm:ml-auto sm:shrink-0">
            <Skeleton className="h-8 w-28 rounded-full max-sm:h-10" />
            <Skeleton className="h-8 w-48 rounded-full max-sm:h-9" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-lg" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Skeleton className="h-4 w-full" />
              </CardContent>
              <CardFooter>
                <Skeleton className="h-8 w-20" />
              </CardFooter>
            </Card>
          ))}
        </div>
      </div>
    </PortalPageContainer>
  );
}
