import { PortalPageContainer } from "@/components/portal/page-container";
import { AccountCardSkeleton, BookingCardSkeleton } from "@/components/integrations/integration-skeletons";
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";

/**
 * Mirrors the page while the account is read. It cannot know which
 * integration it is; once the page renders, its own Suspense fallback shows
 * the provider's card (booking or food order) until the provider answers.
 */
export default function IntegrationLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <PageHeaderSkeleton descriptionWidth="w-96 max-w-full" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" aria-hidden="true">
        <div className="lg:col-span-2">
          <BookingCardSkeleton />
        </div>
        <AccountCardSkeleton />
      </div>
    </PortalPageContainer>
  );
}
