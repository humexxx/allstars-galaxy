import { PortalPageContainer } from "@/components/portal/page-container";
import { AccountCardSkeleton, BookingCardSkeleton, SideCardSkeleton } from "@/components/integrations/integration-skeletons";
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Mirrors the page while the account is read: the toolbar (a picker and two
 * tabs), then the main card beside the side column, whose last card fills it.
 * It cannot know which integration it is; once the page renders, its own
 * Suspense fallbacks show the provider's cards until the provider answers.
 */
export default function IntegrationLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <div className="max-md:hidden">
        <PageHeaderSkeleton descriptionWidth="w-96 max-w-full" />
      </div>
      <div className="flex flex-col gap-6" aria-hidden="true" data-skeleton-wave>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-9 w-full rounded-md sm:w-80" />
          <Skeleton className="h-9 w-44 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="flex flex-col xl:col-span-2 *:flex-1">
            <BookingCardSkeleton />
          </div>
          <div className="flex flex-col gap-6">
            <AccountCardSkeleton />
            <SideCardSkeleton grow />
          </div>
        </div>
      </div>
    </PortalPageContainer>
  );
}
