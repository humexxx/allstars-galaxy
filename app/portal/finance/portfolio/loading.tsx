import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { MarginChartSkeleton } from "@/components/portfolio/chart-skeletons"
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton"
import { PortalPageContainer } from "@/components/portal/page-container"

/**
 * Mirrors the real Portfolio silhouette: compact title + three header actions
 * (hide values, Export, Add transaction; a phone has them in its bars), the tab strip, then the KPI row and
 * the chart card in that order: its large figure over a note, the range
 * switch, the plot (taller from `sm`), and the legend line beside the price
 * status.
 *
 * The page is not known to be an owner's or an investor's until it loads, so
 * the KPI row draws what both share: an owner's two cards sit in the first two
 * of the investor's four columns, and only those two are drawn.
 *
 * Keep the tab count, the action count and the KPI columns in sync with
 * `components/portfolio/portfolio-client.tsx`.
 */
export default function PortfolioLoading() {
  return (
    <PortalPageContainer>
      <section data-skeleton-wave className="flex flex-col gap-6" aria-hidden="true">
        <PageHeaderSkeleton size="compact" actions={3} description={false} actionsInThumbBar />

        {/* Tab strip */}
        <Skeleton className="h-10 w-72 rounded-lg" />

        {/* KPI cards — the first two of a row of four */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-27 w-full rounded-xl" />
          ))}
        </div>

        {/* Chart: an owner's, in its card (an investor's sits on the page) */}
        <Card>
          <CardContent>
            <MarginChartSkeleton />
          </CardContent>
        </Card>
      </section>
    </PortalPageContainer>
  )
}
