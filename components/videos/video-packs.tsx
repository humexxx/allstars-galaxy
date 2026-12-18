"use client";

import { useState } from "react";
import { Globe, ListVideo, Lock, Pencil, Plus, Trash2, Users, X } from "lucide-react";

import {
  addVideoChannelAction,
  deleteVideoPackAction,
  removeVideoChannelAction,
  subscribeToVideoPackAction,
  unsubscribeFromVideoPackAction,
} from "@/app/actions/videos";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Heading, Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import type { VideoChannel, VideoPack } from "@/types/videos";

import { PackDialog } from "./pack-dialog";

const GRID = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";

type Props = { packs: VideoPack[]; discover: VideoPack[]; onCreate: () => void };

/** The reader's packs to fill, the ones they follow, and the ones others share. */
export function VideoPacks({ packs, discover, onCreate }: Props): React.ReactElement {
  const own = packs.filter((pack) => pack.role === "owner");
  const subscribed = packs.filter((pack) => pack.role === "subscriber");

  return (
    <>
      <section className="flex flex-col gap-3">
        <Heading level="h4" asChild>
          <h2>Your packs</h2>
        </Heading>
        {own.length === 0 ? (
          <EmptyState
            variant="card"
            icon={ListVideo}
            title="No packs yet"
            description="Group the channels you follow by subject. Share a pack and other members can subscribe to it."
            action={
              <Button onClick={onCreate}>
                <Plus />
                New pack
              </Button>
            }
          />
        ) : (
          <ul className={GRID}>
            {own.map((pack) => (
              <li key={pack.id} className="flex">
                <OwnPack pack={pack} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {subscribed.length > 0 && (
        <section className="flex flex-col gap-3">
          <Heading level="h4" asChild>
            <h2>Subscribed</h2>
          </Heading>
          <ul className={GRID}>
            {subscribed.map((pack) => (
              <li key={pack.id} className="flex">
                <SharedPack pack={pack} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <Heading level="h4" asChild>
          <h2>Shared by others</h2>
        </Heading>
        {discover.length === 0 ? (
          <Text variant="muted">Nobody else is sharing a pack you have not subscribed to.</Text>
        ) : (
          <ul className={GRID}>
            {discover.map((pack) => (
              <li key={pack.id} className="flex">
                <SharedPack pack={pack} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function ChannelRow({ channel, action }: { channel: VideoChannel; action?: React.ReactNode }): React.ReactElement {
  return (
    <li className="flex min-h-11 items-center gap-3">
      <Avatar className="size-8">
        {channel.avatarUrl && <AvatarImage src={channel.avatarUrl} alt="" />}
        <AvatarFallback>{channel.title.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <a
        href={`https://www.youtube.com/channel/${channel.channelId}`}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 flex-1 truncate rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        {channel.title}
        <span className="sr-only"> on YouTube (opens in a new tab)</span>
      </a>
      {action}
    </li>
  );
}

function subscribersLabel(count: number): string {
  return count === 1 ? "1 subscriber" : `${count} subscribers`;
}

function OwnPack({ pack }: { pack: VideoPack }): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [channel, setChannel] = useState("");
  const [adding, setAdding] = useState(false);

  async function add(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setAdding(true);
    const result = await runAction(addVideoChannelAction({ packId: pack.id, channel }), {
      failure: "Could not add the channel",
    });
    setAdding(false);
    if (result.ok) setChannel("");
  }

  async function remove(): Promise<void> {
    setDeleting(true);
    await runAction(deleteVideoPackAction(pack.id), { success: "Pack deleted", failure: "Could not delete the pack" });
    setDeleting(false);
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-start gap-2">
          <CardTitle className="min-w-0 flex-1 truncate">{pack.name}</CardTitle>
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${pack.name}`} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <ConfirmAction
            title={<>Delete “{pack.name}”?</>}
            description={
              pack.subscribers > 0
                ? `Its channels go with it, and ${subscribersLabel(pack.subscribers)} stop seeing its videos. This cannot be undone.`
                : "Its channels go with it. This cannot be undone."
            }
            pending={deleting}
            onConfirm={remove}
          >
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${pack.name}`}>
              <Trash2 />
            </Button>
          </ConfirmAction>
        </div>
        {pack.description && <CardDescription>{pack.description}</CardDescription>}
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
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {pack.channels.length === 0 ? (
          <Text variant="muted">No channels yet. Add the first one below.</Text>
        ) : (
          <ul className="flex flex-col">
            {pack.channels.map((item) => (
              <ChannelRow
                key={item.channelId}
                channel={item}
                action={
                  <ConfirmAction
                    title={<>Remove {item.title}?</>}
                    description={`Its videos leave “${pack.name}” for you and its subscribers. You can add it again.`}
                    confirmLabel="Remove"
                    onConfirm={async () => {
                      await runAction(removeVideoChannelAction({ packId: pack.id, channelId: item.channelId }), {
                        failure: "Could not remove the channel",
                      });
                    }}
                  >
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.title}`}>
                      <X />
                    </Button>
                  </ConfirmAction>
                }
              />
            ))}
          </ul>
        )}
        <form onSubmit={add} className="mt-auto flex gap-2">
          <Input
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
            placeholder="youtube.com/@channel or @handle"
            aria-label={`Channel to add to ${pack.name}`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" disabled={adding || channel.trim().length < 2}>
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
  const subscribed = pack.role === "subscriber";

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
        <CardTitle className="truncate">{pack.name}</CardTitle>
        <CardDescription>
          By {pack.ownerName}
          {pack.description ? ` · ${pack.description}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <ul className="flex flex-col">
          {pack.channels.map((item) => (
            <ChannelRow key={item.channelId} channel={item} />
          ))}
        </ul>
        <Button
          variant={subscribed ? "outline" : "default"}
          disabled={busy}
          onClick={toggle}
          className="mt-auto self-start"
        >
          {subscribed ? "Unsubscribe" : "Subscribe"}
        </Button>
      </CardContent>
    </Card>
  );
}
