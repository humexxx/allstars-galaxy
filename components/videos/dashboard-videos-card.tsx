import Link from "next/link";
import { ArrowRight, MonitorPlay } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboardVideos } from "@/lib/services/video-packs-service";
import { cn } from "@/lib/utils";
import { getRequestTimeZone, getRequestTodayIso } from "@/lib/utils/request-today";
import { videoWhen } from "@/lib/videos/days";

const VIDEOS_PATH = "/portal/entertainment/videos";

function summary(newToday: number): string {
  if (newToday === 0) return "Nothing new today. The latest from your packs.";
  return newToday === 1 ? "1 new video today" : `${newToday} new videos today`;
}

/** The newest videos of the reader's packs. A tile opens the video on the Videos page. */
export async function DashboardVideosCard({ userId }: { userId: string }): Promise<React.ReactElement | null> {
  const [today, timeZone] = await Promise.all([getRequestTodayIso(), getRequestTimeZone()]);
  const { videos, newToday } = await getDashboardVideos(userId, today, timeZone);

  // No channels followed, no card: Videos is where a first pack is made.
  if (videos.length === 0) return null;

  return (
    <Card className="col-span-full">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <MonitorPlay className="size-5" />
          Videos
        </CardTitle>
        <CardDescription>{summary(newToday)}</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link href={VIDEOS_PATH} aria-label="Open Videos">
              Open <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      {/* One row, as many as keep a picture readable: two on a phone, three, then four. */}
      <CardContent className="@container">
        <ul className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @4xl:grid-cols-4">
          {videos.map((video, i) => {
            const when = videoWhen(video.publishedAt, today, timeZone);
            return (
              <li key={video.id} className={cn("min-w-0", i === 2 && "hidden @xl:block", i > 2 && "hidden @4xl:block")}>
                <Link
                  href={`${VIDEOS_PATH}?play=${video.id}`}
                  className="group -m-2 flex flex-col gap-2 rounded-xl p-2 outline-none transition-colors hover:bg-foreground/5 active:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <span className="relative aspect-video overflow-hidden rounded-lg bg-foreground/10 ring-1 ring-foreground/10 transition-shadow group-hover:ring-foreground/25">
                    {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail CDN, already sized for a tile. */}
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                    />
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="line-clamp-2 text-sm font-medium wrap-anywhere">{video.title}</span>
                    <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
                      <span className="truncate">{video.channelTitle}</span>
                      {/* The channel gives way, never the day: it is cut first. */}
                      <span className={cn("shrink-0", when.isToday && "font-medium text-foreground")}>· {when.label}</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
