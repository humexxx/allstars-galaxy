import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type DashboardCardSkeletonProps = {
  /**
   * The finance card's body: this many figures in a column beside the chart,
   * the first one the larger net-worth figure.
   */
  rail?: number;
  /** The travel card's body: its featured trip tiles. */
  trips?: boolean;
  /** The productivity card's body: today's board beside the habits. */
  board?: boolean;
  /** The videos card's body: its row of video tiles. */
  videos?: boolean;
  className?: string;
};

/**
 * Suspense fallback for the finance, productivity and travel dashboard cards.
 * Every bar is the height of the line box it stands in for — the title is a
 * 24→28px line, the description a 20px one, the action 36px on a phone — and
 * text that wraps is drawn as pieces of its width in a wrapping row, so the
 * bars break onto a second line where the words do. The real card then fills
 * the same box instead of pushing the grid down when it lands. Sport cards
 * have their own (`DashboardSportCardSkeleton`): they share row tracks in
 * pairs.
 */
export function DashboardCardSkeleton({
  rail,
  trips,
  board,
  videos,
  className,
}: DashboardCardSkeletonProps) {
  return (
    <Card className={cn("col-span-full", className)} aria-hidden="true" data-skeleton-wave>
      <CardHeader>
        <Skeleton className="h-6 w-40 sm:h-7" />
        {/* The finance card's header is its plan name alone. */}
        {!rail && <Skeleton className="h-5 w-40 max-w-full" />}
        <CardAction>
          <Skeleton className="h-9 w-20 sm:h-8" />
        </CardAction>
      </CardHeader>
      {rail ? <RailBody figures={rail} /> : null}
      {trips ? <TripsBody /> : null}
      {board ? <BoardBody /> : null}
      {videos ? <VideosBody /> : null}
    </Card>
  );
}

/**
 * The same grid as `DashboardFinanceCard`'s body — figures in a 15rem column,
 * the chart beside it from `@2xl` — with each bar the height of the line box
 * it stands in for (net worth's 36→40px figure, then an eyebrow, 14px and 16px
 * on a phone, over a 20→24px figure per part), so the card swaps in without
 * moving the chart. A part's note is not drawn: which parts have one is data.
 */
function RailBody({ figures }: { figures: number }) {
  return (
    <CardContent className="@container">
      <div className="grid grid-cols-1 gap-6 @2xl:grid-cols-[15rem_minmax(0,1fr)] @2xl:gap-x-8">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <Skeleton className="h-3.5 w-20 max-sm:h-4" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Skeleton className="h-9 w-44 sm:h-10" />
              <Skeleton className="h-5 w-28" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 @xl:grid-cols-4 @2xl:grid-cols-1">
            {Array.from({ length: figures - 1 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1">
                <Skeleton className="h-3.5 w-20 max-sm:h-4" />
                <Skeleton className="h-5 w-24 sm:h-6" />
              </div>
            ))}
          </div>
        </div>
        <ChartStandIn />
      </div>
    </CardContent>
  );
}

/**
 * `DashboardTravelCard`'s tiles: the same grid and the same tile (cover beside
 * the text from `@sm`, at least 176px tall; above it on a phone), with the
 * badge and dates, the title, the place, the next entry's box and the counts
 * pinned to the bottom, as in the real one.
 */
function TripsBody() {
  return (
    <CardContent className="@container">
      <div className="grid gap-3 @3xl:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className={cn(
              "@container overflow-hidden rounded-lg border",
              i > 0 && "hidden @3xl:block"
            )}
          >
            <div className="grid h-full @sm:grid-cols-[10rem_1fr] @xl:grid-cols-[14rem_1fr]">
              <Skeleton className="aspect-video rounded-none @sm:aspect-auto @sm:h-full @sm:min-h-44" />
              <div className="flex min-w-0 flex-col gap-2 p-4">
                <Skeleton className="h-5 w-56 max-w-full" />
                <Skeleton className="h-5 w-48 max-w-full sm:h-6" />
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="mt-auto h-4 w-40" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </CardContent>
  );
}

/** `DashboardVideosCard`'s row of tiles (two, three, then four), each a picture over two lines. */
function VideosBody() {
  return (
    <CardContent className="@container">
      <div className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @4xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cn("flex flex-col gap-2", i === 2 && "hidden @xl:flex", i > 2 && "hidden @4xl:flex")}>
            <Skeleton className="aspect-video w-full rounded-lg" />
            <div className="flex flex-col gap-1">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ))}
      </div>
    </CardContent>
  );
}

/**
 * `DashboardProductivityCard`'s two panels, in its grid: today's board (the
 * ring beside its two lines, the checklist's ticks and titles, the add row
 * under a rule) and the habits, each a name over its day with the week's
 * seven marks and the streak beside it — under it where the panel is too
 * narrow, as the real row wraps.
 */
function BoardBody() {
  return (
    <CardContent className="@container">
      <div className="grid gap-3 @2xl:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-col gap-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          </div>
          <div className="flex flex-col">
            {["w-48", "w-56", "w-40"].map((width, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5">
                <Skeleton className="size-5 rounded-full" />
                <Skeleton className={cn("h-5 max-w-full", width)} />
              </div>
            ))}
          </div>
          <div className="mt-auto flex items-center gap-3 border-t pt-3">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-5 w-36" />
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex min-h-10 items-center justify-between gap-3">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div className="flex flex-col gap-1">
                  <Skeleton className="h-5 w-36" />
                  <Skeleton className="h-3.5 w-28" />
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex gap-1">
                    {Array.from({ length: 7 }).map((_, day) => (
                      <Skeleton key={day} className="size-6 rounded-full" />
                    ))}
                  </div>
                  <Skeleton className="h-5 w-10" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </CardContent>
  );
}

/**
 * The plan chart's stand-in: its gridlines and the shape of a curve, in the
 * chart's own box, so what is loading reads as a chart and not as a grey
 * panel.
 */
export function ChartStandIn({ className }: { className?: string }) {
  return (
    <div
      className={cn("relative w-full overflow-hidden", className ?? "h-64 sm:h-72 @2xl:h-auto @2xl:min-h-96")}
    >
      <div className="absolute inset-0 flex flex-col justify-between py-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-px w-full bg-border/60" />
        ))}
      </div>
      <Skeleton
        className="absolute inset-0 rounded-none"
        style={{
          clipPath:
            "polygon(0% 100%, 0% 78%, 12% 72%, 24% 74%, 36% 62%, 48% 58%, 60% 46%, 72% 44%, 84% 30%, 100% 18%, 100% 100%)",
        }}
      />
    </div>
  );
}
