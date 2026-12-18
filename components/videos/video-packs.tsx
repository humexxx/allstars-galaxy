"use client";

import { useRef, useState } from "react";
import { Globe, Lock, Pencil, Trash2, Users, X } from "lucide-react";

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
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Eyebrow, Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import type { VideoChannel, VideoPack } from "@/types/videos";

import { PackDialog } from "./pack-dialog";

const GRID = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";
/** A pack somebody else made shows this many channels before "Show all". */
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
      <Eyebrow asChild>
        <h2>{title}</h2>
      </Eyebrow>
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
        <Avatar className="size-8">
          {channel.avatarUrl && <AvatarImage src={channel.avatarUrl} alt="" />}
          <AvatarFallback>{channel.title.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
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

function subscribersLabel(count: number): string {
  return count === 1 ? "1 subscriber" : `${count} subscribers`;
}

function channelsLabel(count: number): string {
  return count === 1 ? "1 channel" : `${count} channels`;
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
    const result = await runAction(addVideoChannelAction({ packId: pack.id, channel }), {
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
        {pack.channels.length === 0 ? (
          <Text variant="muted">No channels yet. Paste the first one below.</Text>
        ) : (
          <ul className="flex flex-col">
            {pack.channels.map((item) => (
              <ChannelRow key={item.channelId} channel={item} action={<RemoveChannel pack={pack} channel={item} />} />
            ))}
          </ul>
        )}
        <form onSubmit={add} className="mt-auto flex gap-2">
          <Input
            ref={field}
            name="channel"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
            placeholder="Channel link or @handle"
            aria-label={`Channel to add to ${pack.name}`}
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
          By {pack.ownerName} · {channelsLabel(pack.channels.length)}
        </CardDescription>
        <CardAction>
          <Button variant={subscribed ? "outline" : "default"} size="sm" disabled={busy} onClick={toggle}>
            {busy && <Spinner />}
            {subscribed ? "Unsubscribe" : "Subscribe"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {pack.description && <Text variant="muted">{pack.description}</Text>}
        {pack.channels.length === 0 ? (
          <Text variant="muted">No channels in it right now.</Text>
        ) : (
          <ul className="flex flex-col">
            {shown.map((item) => (
              <ChannelRow key={item.channelId} channel={item} />
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
            Show all {pack.channels.length}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
