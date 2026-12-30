import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { users, videoPackChannels, videoPacks, videoPackSubscriptions, videoPackVideos } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import type { VideoPackData } from "@/schemas/videos";
import { dashboardVideos } from "@/lib/videos/dashboard";
import type {
  DashboardVideos,
  PackVideo,
  Video,
  VideoChannel,
  VideoPack,
  VideoPackRole,
  VideosOverview,
} from "@/types/videos";

import { getChannelFeed, resolveChannel, resolveVideo } from "./youtube-service";

/** A pack is a handful of channels to keep up with, not a directory. */
export const MAX_PACKS = 12;
export const MAX_CHANNELS_PER_PACK = 20;
export const MAX_VIDEOS_PER_PACK = 50;

const NOT_FOUND = "Pack not found";

type PackRow = typeof videoPacks.$inferSelect;

async function channelsOf(packIds: string[]): Promise<Map<string, VideoChannel[]>> {
  const byPack = new Map<string, VideoChannel[]>();
  if (packIds.length === 0) return byPack;
  const rows = await db
    .select()
    .from(videoPackChannels)
    .where(inArray(videoPackChannels.packId, packIds))
    .orderBy(asc(videoPackChannels.title));
  for (const row of rows) {
    const list = byPack.get(row.packId) ?? [];
    list.push({ channelId: row.channelId, title: row.title, handle: row.handle, avatarUrl: row.avatarUrl });
    byPack.set(row.packId, list);
  }
  return byPack;
}

async function savedVideosOf(packIds: string[]): Promise<Map<string, PackVideo[]>> {
  const byPack = new Map<string, PackVideo[]>();
  if (packIds.length === 0) return byPack;
  const rows = await db
    .select()
    .from(videoPackVideos)
    .where(inArray(videoPackVideos.packId, packIds))
    .orderBy(desc(videoPackVideos.createdAt));
  for (const row of rows) {
    const list = byPack.get(row.packId) ?? [];
    list.push({
      videoId: row.videoId,
      title: row.title,
      channelTitle: row.channelTitle,
      isShort: row.isShort,
      addedAt: row.createdAt.toISOString(),
    });
    byPack.set(row.packId, list);
  }
  return byPack;
}

async function subscribersOf(packIds: string[]): Promise<Map<string, number>> {
  if (packIds.length === 0) return new Map();
  const rows = await db
    .select({ packId: videoPackSubscriptions.packId, count: sql<number>`count(*)::int` })
    .from(videoPackSubscriptions)
    .where(inArray(videoPackSubscriptions.packId, packIds))
    .groupBy(videoPackSubscriptions.packId);
  return new Map(rows.map((row) => [row.packId, row.count]));
}

type ListedPack = Pick<PackRow, "id" | "name" | "description" | "isShared"> & {
  role: VideoPackRole;
  ownerName: string | null;
};

/**
 * The packs `which` picks, by name. The reader's subscription and the owner's
 * name are joined on, so `which` can ask about the subscription and nothing
 * has to be read before or after.
 */
async function packsWhere(userId: string, which: SQL | undefined): Promise<ListedPack[]> {
  const rows = await db
    .select({
      id: videoPacks.id,
      name: videoPacks.name,
      description: videoPacks.description,
      isShared: videoPacks.isShared,
      ownerUserId: videoPacks.ownerUserId,
      // A name, never an address: the pack is seen by accounts its owner never met.
      ownerFullName: users.fullName,
      subscription: videoPackSubscriptions.packId,
    })
    .from(videoPacks)
    .leftJoin(
      videoPackSubscriptions,
      and(eq(videoPackSubscriptions.packId, videoPacks.id), eq(videoPackSubscriptions.userId, userId))
    )
    .leftJoin(users, eq(users.id, videoPacks.ownerUserId))
    .where(which)
    .orderBy(asc(videoPacks.name));
  return rows.map(({ ownerUserId, ownerFullName, subscription, ...pack }) => {
    const isOwner = ownerUserId === userId;
    return {
      ...pack,
      role: isOwner ? "owner" : subscription ? "subscriber" : "none",
      ownerName: isOwner ? null : ownerFullName?.trim() || "Another member",
    };
  });
}

/**
 * The reader's packs: the ones they own, then the shared ones they subscribed
 * to. A pack its owner stopped sharing drops out of its subscribers' lists
 * without their subscription being deleted, so sharing it again brings it back.
 */
async function myPacks(userId: string): Promise<ListedPack[]> {
  const packs = await packsWhere(
    userId,
    or(
      eq(videoPacks.ownerUserId, userId),
      and(eq(videoPacks.isShared, true), isNotNull(videoPackSubscriptions.packId))
    )
  );
  return [...packs.filter((pack) => pack.role === "owner"), ...packs.filter((pack) => pack.role !== "owner")];
}

/** What a pack holds: all its videos need, without the subscriber counts a pack's card shows. */
type PackContents = Pick<VideoPack, "id" | "channels" | "videos">;

async function withContents<T extends { id: string }>(packs: T[]): Promise<(T & PackContents)[]> {
  const ids = packs.map((pack) => pack.id);
  const [channels, saved] = await Promise.all([channelsOf(ids), savedVideosOf(ids)]);
  return packs.map((pack) => ({
    ...pack,
    channels: channels.get(pack.id) ?? [],
    videos: saved.get(pack.id) ?? [],
  }));
}

async function shape(packs: ListedPack[]): Promise<VideoPack[]> {
  const [filled, subscribers] = await Promise.all([
    withContents(packs),
    subscribersOf(packs.map((pack) => pack.id)),
  ]);
  return filled.map((pack) => ({ ...pack, subscribers: subscribers.get(pack.id) ?? 0 }));
}

export async function listMyVideoPacks(userId: string): Promise<VideoPack[]> {
  return shape(await myPacks(userId));
}

/** Packs others share that the reader has not subscribed to, with something in them. */
export async function listSharedVideoPacks(userId: string): Promise<VideoPack[]> {
  const packs = await packsWhere(
    userId,
    and(
      eq(videoPacks.isShared, true),
      ne(videoPacks.ownerUserId, userId),
      isNull(videoPackSubscriptions.packId)
    )
  );
  return (await shape(packs)).filter((pack) => pack.channels.length > 0 || pack.videos.length > 0);
}

/**
 * The latest videos of every channel in `packs` and the videos added to them
 * by hand, newest first, each naming the packs it shows in. A video added by
 * hand is dated the day it was added, also when a channel's feed has it too:
 * putting it in a pack is what the reader did last.
 */
export async function videosOfPacks(
  packs: readonly PackContents[]
): Promise<Pick<VideosOverview, "videos" | "unavailable">> {
  const packsOfChannel = new Map<string, { title: string; packIds: string[] }>();
  for (const pack of packs) {
    for (const channel of pack.channels) {
      const entry = packsOfChannel.get(channel.channelId) ?? { title: channel.title, packIds: [] };
      entry.packIds.push(pack.id);
      packsOfChannel.set(channel.channelId, entry);
    }
  }
  const channelIds = [...packsOfChannel.keys()];
  const feeds = await Promise.all(channelIds.map((id) => getChannelFeed(id)));

  const videos: Video[] = [];
  const unavailable: string[] = [];
  feeds.forEach((feed, n) => {
    const { title, packIds } = packsOfChannel.get(channelIds[n])!;
    if (!feed) {
      unavailable.push(title);
      return;
    }
    for (const video of feed.videos) {
      videos.push({ ...video, channelId: feed.channelId, channelTitle: feed.title, saved: false, packIds });
    }
  });
  const byId = new Map(videos.map((video) => [video.id, video]));
  for (const pack of packs) {
    for (const saved of pack.videos) {
      const known = byId.get(saved.videoId);
      const dated = known?.saved ? known : undefined;
      byId.set(saved.videoId, {
        id: saved.videoId,
        title: saved.title,
        channelId: known?.channelId ?? null,
        channelTitle: saved.channelTitle,
        publishedAt: dated && dated.publishedAt > saved.addedAt ? dated.publishedAt : saved.addedAt,
        thumbnailUrl: `https://i.ytimg.com/vi/${saved.videoId}/mqdefault.jpg`,
        isShort: saved.isShort,
        saved: true,
        packIds: [...new Set([...(known?.packIds ?? []), pack.id])],
      });
    }
  }
  const all = [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { videos: all, unavailable };
}

/** The dashboard card's videos; empty when the reader follows no channel. */
export async function getDashboardVideos(userId: string, today: string, timeZone: string): Promise<DashboardVideos> {
  const { videos } = await videosOfPacks(await withContents(await myPacks(userId)));
  return dashboardVideos(videos, today, timeZone);
}

export async function getVideosOverview(userId: string): Promise<VideosOverview> {
  const [packs, discover] = await Promise.all([listMyVideoPacks(userId), listSharedVideoPacks(userId)]);
  return { packs, discover, ...(await videosOfPacks(packs)) };
}

async function ownedPack(packId: string, userId: string): Promise<PackRow> {
  const [pack] = await db
    .select()
    .from(videoPacks)
    .where(and(eq(videoPacks.id, packId), eq(videoPacks.ownerUserId, userId)))
    .limit(1);
  if (!pack) throw new Refusal(NOT_FOUND);
  return pack;
}

export async function createVideoPack(userId: string, data: VideoPackData): Promise<{ id: string }> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoPacks)
    .where(eq(videoPacks.ownerUserId, userId));
  if (count >= MAX_PACKS) throw new Refusal(`You can have up to ${MAX_PACKS} packs. Remove one to add another.`);
  const [pack] = await db
    .insert(videoPacks)
    .values({ ownerUserId: userId, name: data.name, description: data.description, isShared: data.isShared })
    .returning({ id: videoPacks.id });
  return pack;
}

export async function updateVideoPack(packId: string, userId: string, data: VideoPackData): Promise<void> {
  const updated = await db
    .update(videoPacks)
    .set({ name: data.name, description: data.description, isShared: data.isShared, updatedAt: new Date() })
    .where(and(eq(videoPacks.id, packId), eq(videoPacks.ownerUserId, userId)))
    .returning({ id: videoPacks.id });
  if (updated.length === 0) throw new Refusal(NOT_FOUND);
}

export async function deleteVideoPack(packId: string, userId: string): Promise<void> {
  const deleted = await db
    .delete(videoPacks)
    .where(and(eq(videoPacks.id, packId), eq(videoPacks.ownerUserId, userId)))
    .returning({ id: videoPacks.id });
  if (deleted.length === 0) throw new Refusal(NOT_FOUND);
}

/** Looks the channel up on YouTube before saving it: a pack never holds a channel whose videos cannot be read. */
export async function addVideoPackChannel(packId: string, userId: string, channel: string): Promise<VideoChannel> {
  await ownedPack(packId, userId);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoPackChannels)
    .where(eq(videoPackChannels.packId, packId));
  if (count >= MAX_CHANNELS_PER_PACK) {
    throw new Refusal(`A pack holds up to ${MAX_CHANNELS_PER_PACK} channels. Remove one to add another.`);
  }
  const found = await resolveChannel(channel);
  const inserted = await db
    .insert(videoPackChannels)
    .values({ packId, ...found })
    .onConflictDoNothing({ target: [videoPackChannels.packId, videoPackChannels.channelId] })
    .returning({ id: videoPackChannels.id });
  if (inserted.length === 0) throw new Refusal(`${found.title} is already in this pack`);
  return found;
}

export async function removeVideoPackChannel(packId: string, userId: string, channelId: string): Promise<void> {
  await ownedPack(packId, userId);
  await db
    .delete(videoPackChannels)
    .where(and(eq(videoPackChannels.packId, packId), eq(videoPackChannels.channelId, channelId)));
}

/** Looks the video up on YouTube before saving it: a pack never holds a private or removed video. */
export async function addVideoPackVideo(packId: string, userId: string, video: string): Promise<{ title: string }> {
  await ownedPack(packId, userId);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoPackVideos)
    .where(eq(videoPackVideos.packId, packId));
  if (count >= MAX_VIDEOS_PER_PACK) {
    throw new Refusal(`A pack holds up to ${MAX_VIDEOS_PER_PACK} single videos. Remove one to add another.`);
  }
  const found = await resolveVideo(video);
  const inserted = await db
    .insert(videoPackVideos)
    .values({ packId, ...found })
    .onConflictDoNothing({ target: [videoPackVideos.packId, videoPackVideos.videoId] })
    .returning({ id: videoPackVideos.id });
  if (inserted.length === 0) throw new Refusal("That video is already in this pack");
  return { title: found.title };
}

export async function removeVideoPackVideo(packId: string, userId: string, videoId: string): Promise<void> {
  await ownedPack(packId, userId);
  await db.delete(videoPackVideos).where(and(eq(videoPackVideos.packId, packId), eq(videoPackVideos.videoId, videoId)));
}

/** Only a pack its owner shares, and never one's own: the owner already has it. */
export async function subscribeToVideoPack(packId: string, userId: string): Promise<void> {
  const [pack] = await db
    .select({ id: videoPacks.id })
    .from(videoPacks)
    .where(and(eq(videoPacks.id, packId), eq(videoPacks.isShared, true), ne(videoPacks.ownerUserId, userId)))
    .limit(1);
  if (!pack) throw new Refusal(NOT_FOUND);
  await db
    .insert(videoPackSubscriptions)
    .values({ packId, userId })
    .onConflictDoNothing({ target: [videoPackSubscriptions.packId, videoPackSubscriptions.userId] });
}

export async function unsubscribeFromVideoPack(packId: string, userId: string): Promise<void> {
  await db
    .delete(videoPackSubscriptions)
    .where(and(eq(videoPackSubscriptions.packId, packId), eq(videoPackSubscriptions.userId, userId)));
}
