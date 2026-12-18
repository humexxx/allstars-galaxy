import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * The Watch tab: the tabs in the header, the switch, then the grid of video cards. The
 * header row stays on a phone, where the real one keeps its tabs.
 */
export default function VideosLoading(): React.ReactElement {
  return (
    <>
      <span className="sr-only" role="status">
        Loading…
      </span>
      <PageHeaderSkeleton actions={2} description={false} />
      <div className="flex flex-col gap-6" aria-hidden="true">
        <Skeleton className="h-8 w-44 rounded-lg max-sm:h-10" />
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-y-6 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, n) => (
            <div key={n} className="flex gap-3 sm:flex-col sm:gap-2">
              <Skeleton className="aspect-video w-40 shrink-0 rounded-lg sm:w-full" />
              <div className="flex min-w-0 flex-1 gap-3">
                <Skeleton className="size-8 shrink-0 rounded-full max-sm:hidden" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
