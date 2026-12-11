import { PortalPageContainer } from "@/components/portal/page-container";
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the page: the search and the All / Yours switch, then the list of rows. */
export default function IntegrationsLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <PageHeaderSkeleton descriptionWidth="w-96 max-w-full" />
      <div className="flex flex-col gap-4" aria-hidden="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-10 w-full sm:max-w-md" />
          <Skeleton className="h-8 w-36 sm:ml-auto" />
        </div>
        <Card className="gap-0 py-0">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3 border-b p-4 last:border-b-0 sm:px-6">
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-full max-w-md" />
              </div>
              <Skeleton className="hidden h-8 w-20 sm:block" />
            </div>
          ))}
        </Card>
      </div>
    </PortalPageContainer>
  );
}
