"use client";

import { useRef, useState } from "react";
import { Globe, Lock, Pencil, Trash2, Users, X } from "lucide-react";

import {
  addPackVideoAction,
  addVideoChannelAction,
  deleteVideoPackAction,
  removePackVideoAction,
  removeVideoChannelAction,
  subscribeToVideoPackAction,
  unsubscribeFromVideoPackAction,
} from "@/app/actions/videos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { runAction } from "@/lib/actions/run";
import { formatShortDay } from "@/lib/utils/date";
import { parseVideoRef } from "@/lib/videos/youtube-parse";
import type { PackVideo, VideoChannel, VideoPack } from "@/types/videos";

import { ChannelAvatar } from "./channel-avatar";
import { PackDialog } from "./pack-dialog";

const GRID = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";
/** A list in a pack card (channels somebody else chose, single videos) shows this many rows before "Show all". */
const PREVIEW = 4;

type Props = { packs: VideoPack[]; discover: VideoPack[] };

/** The reader's packs to fill, the ones they follow, and the ones others share. */
export function VideoPacks({ packs, discover }: Props): React.ReactElement {
  const own = packs.filter((pack) => pack.role === "owner");
  const subscribed = packs.filter((pack) => pack.role === "subscriber");

  return (
    <>
      {own.length > 0 && (
        <PackSection title="Your packs">
          {own.map((pack) => (
            <li key={pack.id} className="flex">
              <OwnPack pack={pack} />
            </li>
          ))}
        </PackSection>
      )}
      {subscribed.length > 0 && (
        <PackSection title="Subscribed">
          {subscribed.map((pack) => (
            <li key={pack.id} className="flex">
              <SharedPack pack={pack} />
            </li>
          ))}
        </PackSection>
      )}
      {discover.length > 0 && (
        <PackSection title="Shared by others">
          {discover.map((pack) => (
            <li key={pack.id} className="flex">
              <SharedPack pack={pack} />
            </li>
          ))}
        </PackSection>
      )}
    </>
  );
}

function PackSection({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className="flex flex-col gap-3">
      <Heading level="h5" as="h2">
        {title}
      </Heading>
      <ul className={GRID}>{children}</ul>
    </section>
  );
}

/** The whole row opens the channel on YouTube; what removes it sits beside the link, not inside it. */
function ChannelRow({ channel, action }: { channel: VideoChannel; action?: React.ReactNode }): React.ReactElement {
  return (
    <li className="flex items-center gap-1">
      <a
        href={`https://www.youtube.com/channel/${channel.channelId}`}
        target="_blank"
        rel="noreferrer"
        className="-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChannelAvatar title={channel.title} src={channel.avatarUrl} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{channel.title}</span>
          {channel.handle && <span className="truncate text-xs text-muted-foreground">{channel.handle}</span>}
        </span>
        <span className="sr-only"> on YouTube (opens in a new tab)</span>
      </a>
      {action}
    </li>
  );
}

/** A video added by hand: its picture, its title and the day it went in. The row opens it on YouTube. */
function SavedVideoRow({ video, action }: { video: PackVideo; action?: React.ReactNode }): React.ReactElement {
  const timeZone = useReaderTimeZone();
  return (
    <li className="flex items-center gap-1">
      <a
        href={`https://www.youtube.com/watch?v=${video.videoId}`}
        target="_blank"
        rel="noreferrer"
        className="-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail CDN, already small. */}
        <img
          src={`https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`}
          alt=""
          loading="lazy"
          decoding="async"
          className="aspect-video w-16 shrink-0 rounded-md bg-foreground/10 object-cover"
        />
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2 text-sm font-medium wrap-anywhere">{video.title}</span>
          <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
            <span className="truncate">{video.channelTitle}</span>
            <span className="shrink-0">· Added {formatShortDay(video.addedAt, timeZone)}</span>
          </span>
        </span>
        <span className="sr-only"> on YouTube (opens in a new tab)</span>
      </a>
      {action}
    </li>
  );
}

function RemoveSavedVideo({ pack, video }: { pack: VideoPack; video: PackVideo }): React.ReactElement {
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    setRemoving(true);
    await runAction(removePackVideoAction({ packId: pack.id, videoId: video.videoId }), {
      failure: "Could not remove the video",
    });
    setRemoving(false);
  }

  return (
    <ConfirmAction
      title={<>Remove this video?</>}
      description={`“${video.title}” leaves “${pack.name}” for you and its subscribers. You can add it again.`}
      confirmLabel="Remove"
      pendingLabel="Removing…"
      pending={removing}
      onConfirm={remove}
    >
      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${video.title}`}>
        <X />
      </Button>
    </ConfirmAction>
  );
}

function SavedVideos({ pack, removable }: { pack: VideoPack; removable?: boolean }): React.ReactElement | null {
  const [all, setAll] = useState(false);
  if (pack.videos.length === 0) return null;
  const shown = all ? pack.videos : pack.videos.slice(0, PREVIEW);
  return (
    <div className="flex flex-col gap-1">
      <Eyebrow asChild>
        <h4>Single videos</h4>
      </Eyebrow>
      <ul className="flex flex-col">
        {shown.map((video) => (
          <SavedVideoRow
            key={video.videoId}
            video={video}
            action={removable ? <RemoveSavedVideo pack={pack} video={video} /> : undefined}
          />
        ))}
      </ul>
      {shown.length < pack.videos.length && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
          Show all {pack.videos.length} videos
        </Button>
      )}
    </div>
  );
}

function subscribersLabel(count: number): string {
  return count === 1 ? "1 subscriber" : `${count} subscribers`;
}

function contentsLabel(pack: VideoPack): string {
  const channels = pack.channels.length === 1 ? "1 channel" : `${pack.channels.length} channels`;
  if (pack.videos.length === 0) return channels;
  const videos = pack.videos.length === 1 ? "1 video" : `${pack.videos.length} videos`;
  return pack.channels.length === 0 ? videos : `${channels} · ${videos}`;
}

function RemoveChannel({ pack, channel }: { pack: VideoPack; channel: VideoChannel }): React.ReactElement {
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    setRemoving(true);
    await runAction(removeVideoChannelAction({ packId: pack.id, channelId: channel.channelId }), {
      failure: "Could not remove the channel",
    });
    setRemoving(false);
  }

  return (
    <ConfirmAction
      title={<>Remove {channel.title}?</>}
      description={`Its videos leave “${pack.name}” for you and its subscribers. You can add it again.`}
      confirmLabel="Remove"
      pendingLabel="Removing…"
      pending={removing}
      onConfirm={remove}
    >
      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${channel.title}`}>
        <X />
      </Button>
    </ConfirmAction>
  );
}

function OwnPack({ pack }: { pack: VideoPack }): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [channel, setChannel] = useState("");
  const [adding, setAdding] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function add(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (adding || channel.trim().length < 2) return;
    setAdding(true);
    // One field for both: a video's address is told from a channel's before asking.
    const result = parseVideoRef(channel)
      ? await runAction(addPackVideoAction({ packId: pack.id, video: channel }), {
          success: "Video added",
          failure: "Could not add the video",
        })
      : await runAction(addVideoChannelAction({ packId: pack.id, channel }), {
          failure: "Could not add the channel",
        });
    setAdding(false);
    if (result.ok) setChannel("");
    // Back to the field either way: the next link, or this one to correct.
    field.current?.focus();
  }

  async function remove(): Promise<void> {
    setDeleting(true);
    await runAction(deleteVideoPackAction(pack.id), { success: "Pack deleted", failure: "Could not delete the pack" });
    setDeleting(false);
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle as="h3" className="line-clamp-2 wrap-break-word">
          {pack.name}
        </CardTitle>
        {pack.description && <CardDescription>{pack.description}</CardDescription>}
        <CardAction className="flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${pack.name}`} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <ConfirmAction
            title={<>Delete “{pack.name}”?</>}
            description={
              pack.subscribers > 0
                ? `What is in it goes with it, and ${subscribersLabel(pack.subscribers)} stop seeing its videos. This cannot be undone.`
                : "What is in it goes with it. This cannot be undone."
            }
            pending={deleting}
            onConfirm={remove}
          >
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${pack.name}`}>
              <Trash2 />
            </Button>
          </ConfirmAction>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {pack.isShared ? (
            <>
              <Badge variant="info">
                <Globe />
                Shared
              </Badge>
              <Text variant="small" className="flex items-center gap-1">
                <Users className="size-3.5" aria-hidden />
                {subscribersLabel(pack.subscribers)}
              </Text>
            </>
          ) : (
            <Badge variant="outline">
              <Lock />
              Only you
            </Badge>
          )}
        </div>
        {pack.channels.length === 0 && pack.videos.length === 0 && (
          <Text variant="muted">Nothing in it yet. Paste a channel or a single video below.</Text>
        )}
        {pack.channels.length > 0 && (
          <ul className="flex flex-col">
            {pack.channels.map((item) => (
              <ChannelRow key={item.channelId} channel={item} action={<RemoveChannel pack={pack} channel={item} />} />
            ))}
          </ul>
        )}
        <SavedVideos pack={pack} removable />
        <form onSubmit={add} className="mt-auto flex gap-2">
          <Input
            ref={field}
            name="channel"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
            placeholder="Channel or video link"
            aria-label={`Channel or video to add to ${pack.name}`}
            inputMode="url"
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" disabled={adding}>
            {adding && <Spinner />}
            {adding ? "Adding…" : "Add"}
          </Button>
        </form>
      </CardContent>
      <PackDialog open={editing} onOpenChange={setEditing} pack={pack} />
    </Card>
  );
}

function SharedPack({ pack }: { pack: VideoPack }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const subscribed = pack.role === "subscriber";
  const shown = all ? pack.channels : pack.channels.slice(0, PREVIEW);
  const hidden = pack.channels.length - shown.length;

  async function toggle(): Promise<void> {
    setBusy(true);
    await runAction(
      subscribed ? unsubscribeFromVideoPackAction(pack.id) : subscribeToVideoPackAction(pack.id),
      subscribed
        ? { success: `Unsubscribed from ${pack.name}`, failure: "Could not unsubscribe" }
        : { success: `Subscribed to ${pack.name}`, failure: "Could not subscribe" }
    );
    setBusy(false);
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle as="h3" className="line-clamp-2 wrap-break-word">
          {pack.name}
        </CardTitle>
        <CardDescription>
          By {pack.ownerName} · {contentsLabel(pack)}
        </CardDescription>
        <CardAction>
          <Button variant={subscribed ? "outline" : "secondary"} size="sm" disabled={busy} onClick={toggle}>
            {busy && <Spinner />}
            {subscribed ? "Unsubscribe" : "Subscribe"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {pack.description && <Text variant="muted">{pack.description}</Text>}
        {pack.channels.length === 0 && pack.videos.length === 0 && (
          <Text variant="muted">Nothing in it right now.</Text>
        )}
        {pack.channels.length > 0 && (
          <ul className="flex flex-col">
            {shown.map((item) => (
              <ChannelRow key={item.channelId} channel={item} />
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
            Show all {pack.channels.length} channels
          </Button>
        )}
        <SavedVideos pack={pack} />
      </CardContent>
    </Card>
  );
}
