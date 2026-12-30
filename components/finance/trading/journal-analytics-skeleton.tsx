import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Bar heights (share of half the plot) a P&L-by-period chart stands in with: some up, some down. */
const BARS = [0.55, -0.3, 0.8, 0.4, -0.6, 0.25, 0.7] as const;
const BREAKDOWN = [100, 78, 60, 44, 30, 18] as const;

/**
 * `JournalAnalyticsMain` while its chunk loads: the balance curve under its
 * title and two legend chips, then the two P&L-by-period charts, bars rising
 * and falling from their zero line.
 */
export function JournalAnalyticsMainSkeleton(): React.ReactElement {
  return (
    <div data-skeleton-wave aria-hidden="true" className="flex flex-col gap-6 xl:min-h-0 xl:flex-1">
      <div className="flex flex-col gap-3 xl:min-h-0 xl:flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Skeleton className="my-0.5 h-4 w-28 sm:h-5" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <ChartStandIn className="h-64 sm:h-72 xl:h-auto xl:min-h-0 xl:flex-1" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((chart) => (
          <div key={chart} className="flex flex-col gap-3">
            <Skeleton className="my-0.5 h-4 w-24 sm:h-5" />
            <div className="relative flex h-40 items-center gap-2 px-2">
              <div className="absolute inset-x-0 top-1/2 h-px bg-border/60" />
              {BARS.map((share, i) => (
                <div key={i} className="flex h-full flex-1 flex-col">
                  <div className="flex flex-1 items-end">
                    {share > 0 && <Skeleton className="w-full rounded-b-none" style={{ height: `${share * 100}%` }} />}
                  </div>
                  <div className="flex flex-1 items-start">
                    {share < 0 && <Skeleton className="w-full rounded-t-none" style={{ height: `${-share * 100}%` }} />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** `JournalAnalyticsSide` while it loads: the Stats list, then the breakdown's rows of shrinking bars. */
export function JournalAnalyticsSideSkeleton(): React.ReactElement {
  return (
    <div data-skeleton-wave aria-hidden="true" className="contents">
      <Card className="gap-3">
        <CardHeader>
          <Skeleton className="my-0.5 h-4 w-12 sm:h-5" />
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-2.5 w-28" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="gap-3 xl:min-h-0 xl:flex-1">
        <CardHeader>
          <Skeleton className="my-0.5 h-4 w-24 sm:h-5" />
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {BREAKDOWN.map((width, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-20" />
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <Skeleton className="h-full rounded-full bg-foreground/10" style={{ width: `${width}%` }} />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
