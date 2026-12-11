import { PortalPageContainer } from "@/components/portal/page-container";
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Card, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function CardSkeleton(): React.ReactElement {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-32" />
      </CardHeader>
      <CardFooter>
        <Skeleton className="h-8 w-24" />
      </CardFooter>
    </Card>
  );
}

/** Mirrors the page: your integrations, then the searchable catalog. */
export default function IntegrationsLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <PageHeaderSkeleton descriptionWidth="w-96 max-w-full" />
      <div className="flex flex-col gap-10" aria-hidden="true">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-36" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <CardSkeleton />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-9 w-full max-w-md" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <CardSkeleton />
          </div>
        </div>
      </div>
    </PortalPageContainer>
  );
}
