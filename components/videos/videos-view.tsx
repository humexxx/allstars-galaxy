"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, MonitorPlay, Plus, RefreshCw } from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { videoWhen, type VideoWhen } from "@/lib/videos/days";
import type { Video, VideosOverview } from "@/types/videos";

import { ChannelAvatar } from "./channel-avatar";
import { PackDialog } from "./pack-dialog";
import { useVideoKind, VIDEO_KINDS, type VideoKind } from "./use-video-kind";
import { useWatched } from "./use-watched";
import { VideoPacks } from "./video-packs";

/** What one view lists: a fortnight of a daily channel, times a few channels. */
const MAX_SHOWN = 120;

/**
 * The channels a reader follows, as packs: what they uploaded lately on one
 * tab, the packs themselves on the other. A video plays here, in YouTube's
 * own player, with whatever YouTube account the browser is signed in to.
 */
export function VideosView({
  overview,
  today,
  play: asked,
}: {
  overview: VideosOverview;
  today: string;
  /** A video to open at once: what a dashboard tile links to. */
  play?: string;
}): React.ReactElement {
  const { packs, discover, videos, unavailable } = overview;
  const [tab, setTab] = useState("watch");
  const router = useRouter();
  const [retrying, retry] = useTransition();
  const [packId, setPackId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Video | null>(
    () => overview.videos.find((video) => video.id === asked) ?? null
  );
  const [creating, setCreating] = useState(false);
  const timeZone = useReaderTimeZone();
  const { watched, markWatched } = useWatched();
  const [kind, setKind] = useVideoKind();

  // A pack removed while it was the filter leaves the filter pointing nowhere.
  const filter = packId && packs.some((pack) => pack.id === packId) ? packId : null;
  // Cut to length after narrowing, never before: a quiet pack's videos are
  // all older than a busy one's, and a cap on the whole list left it empty.
  const shown = useMemo(
    () =>
      videos
        .filter((video) => !filter || video.packIds.includes(filter))
        .filter((video) => kind === "all" || video.isShort === (kind === "shorts"))
        .slice(0, MAX_SHOWN),
    [videos, filter, kind]
  );
  const withChannels = packs.filter((pack) => pack.channels.length > 0 || pack.videos.length > 0);
  const avatars = useMemo(
    () => new Map(packs.flatMap((pack) => pack.channels.map((channel) => [channel.channelId, channel.avatarUrl]))),
    [packs]
  );

  // Whatever opened it: a card here, or a tile on the dashboard.
  useEffect(() => {
    if (playing) markWatched(playing.id);
  }, [playing, markWatched]);

  const newPack = (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      New pack
    </Button>
  );

  const packDialog = <PackDialog open={creating} onOpenChange={setCreating} onCreated={() => setTab("packs")} />;

  // Nothing of the reader's yet. With packs others share, those are the page:
  // a centred invitation above a left-hung list read as two unrelated pages.
  if (packs.length === 0) {
    return (
      <>
        {discover.length > 0 ? (
          <>
            <PageHeader
              title="Videos"
              description="A pack is a set of YouTube channels, and single videos, to follow together. Subscribe to one somebody shares, or make your own."
              actions={<ThumbBar>{newPack}</ThumbBar>}
            />
            <div className="flex flex-col gap-8">
              <VideoPacks packs={packs} discover={discover} />
            </div>
          </>
        ) : (
          <>
            <PageHeader title="Videos" />
            <EmptyState
              variant="card"
              icon={MonitorPlay}
              title="Follow channels in packs"
              description="A pack is a set of YouTube channels on one subject. Make one, add the channels or single videos, and what is new shows up here every day."
              action={<ThumbBar>{newPack}</ThumbBar>}
            />
          </>
        )}
        {packDialog}
      </>
    );
  }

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
            {/* The thumb's button while managing packs. Over the feed it covered the videos. */}
            {tab === "packs" ? <ThumbBar>{newPack}</ThumbBar> : <span className="max-md:hidden">{newPack}</span>}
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
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            {withChannels.length > 1 && (
              <div role="group" aria-label="Filter by pack" className="relative -m-1 flex min-w-0 gap-1.5 overflow-x-auto p-1 no-scrollbar">
                <PackChip current={filter === null} onClick={() => setPackId(null)}>
                  All
                </PackChip>
                {withChannels.map((pack) => (
                  <PackChip key={pack.id} current={filter === pack.id} onClick={() => setPackId(pack.id)}>
                    {pack.name}
                  </PackChip>
                ))}
              </div>
            )}
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Videos, Shorts or both"
                value={kind}
                onValueChange={(next) => next && setKind(next as VideoKind)}
              >
                {VIDEO_KINDS.map(([value, label]) => (
                  <ToggleGroupItem key={value} value={value} className="max-sm:px-3">
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {unavailable.length > 0 && videos.length > 0 && (
              <Alert>
                <AlertDescription>
                  YouTube did not answer for {unavailable.join(", ")}. Their videos are back when it does.
                </AlertDescription>
              </Alert>
            )}
            {videos.length === 0 && unavailable.length > 0 ? (
              <EmptyState
                variant="inline"
                icon={MonitorPlay}
                title="YouTube is not answering"
                description="Your packs are fine. The videos could not be read just now."
                action={
                  <Button variant="outline" disabled={retrying} onClick={() => retry(() => router.refresh())}>
                    {retrying ? <Spinner /> : <RefreshCw />}
                    Try again
                  </Button>
                }
              />
            ) : shown.length === 0 ? (
              <EmptyState
                variant="inline"
                icon={MonitorPlay}
                title={kind === "shorts" ? "No Shorts here" : "No videos to show"}
                description={
                  kind === "all"
                    ? "These channels have not uploaded anything YouTube lists yet."
                    : kind === "shorts"
                      ? "These channels have no recent Shorts. Their full videos are under Videos."
                      : "These channels have no recent full videos. Their Shorts are under Shorts."
                }
              />
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 sm:gap-y-6 lg:grid-cols-3 xl:grid-cols-4">
                {shown.map((video) => (
                  // The hover surface reaches past the picture, as the card's padding.
                  <li key={video.id} className="-m-2">
                    <VideoCard
                      video={video}
                      when={videoWhen(video.publishedAt, today, timeZone)}
                      avatarUrl={(video.channelId && avatars.get(video.channelId)) || null}
                      watched={watched.has(video.id)}
                      onPlay={() => setPlaying(video)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </TabsContent>

      <TabsContent value="packs" className="flex flex-col gap-8">
        <VideoPacks packs={packs} discover={discover} />
      </TabsContent>

      {packDialog}
      <Player
        video={playing}
        onClose={() => {
          setPlaying(null);
          // A reload should not start the dashboard's video again.
          if (asked) window.history.replaceState(null, "", window.location.pathname);
        }}
      />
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
      aria-pressed={current}
      onClick={onClick}
      className="shrink-0 rounded-full"
    >
      {children}
    </Button>
  );
}

/** Beside its picture on a phone, where a column of full-width pictures showed two videos a screen; under it from `sm`. */
function VideoCard({
  video,
  when,
  avatarUrl,
  watched,
  onPlay,
}: {
  video: Video;
  when: VideoWhen;
  avatarUrl: string | null;
  watched: boolean;
  onPlay: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex w-full cursor-pointer gap-3 rounded-xl p-2 text-left outline-none transition-colors hover:bg-muted active:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none sm:flex-col sm:gap-2"
    >
      <span className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-foreground/10 ring-1 ring-foreground/10 transition-shadow group-hover:ring-foreground/25 sm:w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail CDN, already sized for a card. */}
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn(
            "size-full object-cover transition-[transform,opacity] duration-300 group-hover:scale-105 motion-reduce:transition-none",
            watched && "opacity-50"
          )}
        />
        {video.isShort && (
          <span className="absolute top-1.5 left-1.5 rounded-sm bg-background/90 px-1.5 py-0.5 text-2xs font-medium text-foreground">
            Short
          </span>
        )}
        {watched && (
          <span className="absolute bottom-1.5 left-1.5 rounded-sm bg-background/90 px-1.5 py-0.5 text-2xs font-medium text-foreground">
            Watched
          </span>
        )}
      </span>
      <span className="flex min-w-0 gap-3">
        <ChannelAvatar title={video.channelTitle} src={avatarUrl} className="mt-0.5 max-sm:hidden" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className={cn("line-clamp-3 text-sm font-medium wrap-anywhere sm:line-clamp-2", watched && "text-muted-foreground")}>{video.title}</span>
          <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
            <span className="truncate">{video.channelTitle}</span>
            {/* The channel gives way, never the day: it is cut first. */}
            <span className={cn("shrink-0", when.isToday && "font-medium text-foreground")}>· {when.label}</span>
          </span>
        </span>
      </span>
    </button>
  );
}

function Player({ video, onClose }: { video: Video | null; onClose: () => void }): React.ReactElement {
  // The title stays through the closing; only the frame goes at once, and the sound with it.
  const [last, setLast] = useState(video);
  if (video && video !== last) setLast(video);
  const shown = video ?? last;

  return (
    <Dialog open={video !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="gap-4 p-3 sm:max-w-4xl sm:p-4"
        // The first thing to focus would be YouTube's frame, and a frame keeps
        // every key to itself: Escape no longer closed the dialog.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        {shown && (
          <>
            <DialogHeader className="pr-8 text-left">
              <DialogTitle className="line-clamp-2 text-base">{shown.title}</DialogTitle>
              <DialogDescription>{shown.channelTitle}</DialogDescription>
            </DialogHeader>
            <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
              {video && (
              <iframe
                // YouTube's host without tracking cookies. It starts playing: opening it was the press.
                src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
                title={video.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="size-full border-0"
              />
              )}
            </div>
            <Button variant="ghost" size="sm" asChild className="self-start">
              <a href={`https://www.youtube.com/watch?v=${shown.id}`} target="_blank" rel="noreferrer">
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
