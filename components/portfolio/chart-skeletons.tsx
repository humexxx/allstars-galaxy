import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * `PerformanceChart` while it loads, in its own shape and on the page with no
 * card, as the chart is: the title over the range's gain, the range switch,
 * the curve at the plot's height, and the note under it.
 */
export function PerformanceChartSkeleton(): React.ReactElement {
  return (
    <div data-skeleton-wave aria-hidden="true" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-8 w-64 rounded-lg" />
      </div>
      <ChartStandIn className="h-72 sm:h-80" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
  );
}

/**
 * The body of `MarginChart`'s card while it loads: the large figure with the
 * margin under it, the range switch and Filters, the curve at the plot's
 * height, and the legend line beside the price status.
 */
export function MarginChartSkeleton(): React.ReactElement {
  return (
    <div data-skeleton-wave aria-hidden="true" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-56 sm:h-10" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-8 w-80 max-w-full rounded-lg" />
      </div>
      <ChartStandIn className="h-72 sm:h-80" />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Skeleton className="h-8 w-full sm:h-4 sm:w-96" />
        <Skeleton className="h-6 w-72" />
      </div>
    </div>
  );
}
