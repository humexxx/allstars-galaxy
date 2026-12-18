"use client";

import { useMemo, useState } from "react";
import { ExternalLink, MonitorPlay, Plus } from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eyebrow, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { groupVideosByDay, videoTime } from "@/lib/videos/days";
import type { Video, VideosOverview } from "@/types/videos";

import { PackDialog } from "./pack-dialog";
import { VideoPacks } from "./video-packs";

/**
 * The channels a reader follows, as packs: what they uploaded lately on one
 * tab, the packs themselves on the other. A video plays here, in YouTube's
 * own player, with whatever YouTube account the browser is signed in to.
 */
export function VideosView({ overview, today }: { overview: VideosOverview; today: string }): React.ReactElement {
  const { packs, discover, videos, unavailable } = overview;
  const [tab, setTab] = useState(packs.length === 0 ? "packs" : "watch");
  const [packId, setPackId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Video | null>(null);
  const [creating, setCreating] = useState(false);
  const timeZone = useReaderTimeZone();

  // A pack removed while it was the filter leaves the filter pointing nowhere.
  const filter = packId && packs.some((pack) => pack.id === packId) ? packId : null;
  const shown = useMemo(
    () => (filter ? videos.filter((video) => video.packIds.includes(filter)) : videos),
    [videos, filter]
  );
  const days = useMemo(() => groupVideosByDay(shown, today, timeZone), [shown, today, timeZone]);
  const withChannels = packs.filter((pack) => pack.channels.length > 0);

  const newPack = (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      New pack
    </Button>
  );

  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-1 flex-col gap-6">
      <PageHeader
        title="Videos"
        actions={
          <>
            <TabsList>
              <TabsTrigger value="watch">Watch</TabsTrigger>
              <TabsTrigger value="packs">Packs</TabsTrigger>
            </TabsList>
            <ThumbBar>{newPack}</ThumbBar>
          </>
        }
      />

      <TabsContent value="watch" className="flex flex-col gap-6">
        {withChannels.length === 0 ? (
          <EmptyState
            variant="card"
            icon={MonitorPlay}
            title="Nothing to watch yet"
            description="A pack is a set of YouTube channels you follow together. Make one, add the channels, and their new videos show up here every day."
            action={<Button onClick={() => setTab("packs")}>Set up your packs</Button>}
          />
        ) : (
          <>
            {withChannels.length > 1 && (
              <nav aria-label="Packs" className="-m-1 flex gap-1.5 overflow-x-auto p-1 no-scrollbar">
                <PackChip current={filter === null} onClick={() => setPackId(null)}>
                  All
                </PackChip>
                {withChannels.map((pack) => (
                  <PackChip key={pack.id} current={filter === pack.id} onClick={() => setPackId(pack.id)}>
                    {pack.name}
                  </PackChip>
                ))}
              </nav>
            )}
            {unavailable.length > 0 && (
              <Text variant="small" role="status">
                YouTube did not answer for {unavailable.join(", ")}. Their videos are back when it does.
              </Text>
            )}
            {days.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={MonitorPlay}
                title="No videos to show"
                description="These channels have not uploaded anything YouTube lists yet."
              />
            ) : (
              days.map((day) => (
                <section key={day.key} className="flex flex-col gap-3">
                  <Eyebrow asChild>
                    <h2>{day.label}</h2>
                  </Eyebrow>
                  <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2 sm:gap-y-5 lg:grid-cols-3 xl:grid-cols-4">
                    {day.videos.map((video) => (
                      <li key={video.id}>
                        <VideoCard video={video} when={videoTime(video.publishedAt, timeZone)} onPlay={() => setPlaying(video)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </>
        )}
      </TabsContent>

      <TabsContent value="packs" className="flex flex-col gap-8">
        <VideoPacks packs={packs} discover={discover} onCreate={() => setCreating(true)} />
      </TabsContent>

      <PackDialog open={creating} onOpenChange={setCreating} />
      <Player video={playing} onClose={() => setPlaying(null)} />
    </Tabs>
  );
}

function PackChip({
  current,
  onClick,
  children,
}: {
  current: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Button
      size="sm"
      variant={current ? "secondary" : "outline"}
      aria-current={current ? "true" : undefined}
      onClick={onClick}
      className="shrink-0"
    >
      {children}
    </Button>
  );
}

/** Beside its picture on a phone, where a column of full-width pictures showed two videos a screen; under it from `sm`. */
function VideoCard({ video, when, onPlay }: { video: Video; when: string; onPlay: () => void }): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex w-full gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:flex-col sm:gap-2"
    >
      <span className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10 transition-shadow group-hover:ring-foreground/25 sm:w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail CDN, already sized for a card. */}
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
        />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="line-clamp-2 text-sm font-medium">{video.title}</span>
        <span className="truncate text-xs text-muted-foreground">
          {video.channelTitle} · {when}
        </span>
      </span>
    </button>
  );
}

function Player({ video, onClose }: { video: Video | null; onClose: () => void }): React.ReactElement {
  return (
    <Dialog open={video !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("gap-3 p-3 sm:max-w-4xl sm:p-4")}>
        {video && (
          <>
            <DialogHeader className="pr-8 text-left">
              <DialogTitle className="line-clamp-2 text-base">{video.title}</DialogTitle>
              <DialogDescription>{video.channelTitle}</DialogDescription>
            </DialogHeader>
            <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
              <iframe
                // The no-cookie host: YouTube sets nothing until the reader presses play.
                src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
                title={video.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="size-full border-0"
              />
            </div>
            <Button variant="ghost" size="sm" asChild className="self-start">
              <a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">
                <ExternalLink />
                Open on YouTube
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
