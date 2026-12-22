import "server-only";

import { cache } from "react";
import { and, asc, desc, eq, inArray, ne, notInArray, or, sql } from "drizzle-orm";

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

async function ownerNames(rows: PackRow[], userId: string): Promise<Map<string, string>> {
  const others = [...new Set(rows.map((row) => row.ownerUserId).filter((id) => id !== userId))];
  if (others.length === 0) return new Map();
  const found = await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(inArray(users.id, others));
  // A name, never an address: the pack is seen by accounts its owner never met.
  return new Map(found.map((user) => [user.id, user.fullName?.trim() || "Another member"]));
}

async function shape(rows: PackRow[], userId: string, subscribed: ReadonlySet<string>): Promise<VideoPack[]> {
  const ids = rows.map((row) => row.id);
  const [channels, saved, subscribers, owners] = await Promise.all([
    channelsOf(ids),
    savedVideosOf(ids),
    subscribersOf(ids),
    ownerNames(rows, userId),
  ]);
  return rows.map((row) => {
    const role: VideoPackRole = row.ownerUserId === userId ? "owner" : subscribed.has(row.id) ? "subscriber" : "none";
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isShared: row.isShared,
      role,
      ownerName: role === "owner" ? null : (owners.get(row.ownerUserId) ?? "Another member"),
      subscribers: subscribers.get(row.id) ?? 0,
      channels: channels.get(row.id) ?? [],
      videos: saved.get(row.id) ?? [],
    };
  });
}

/** Once per request: the overview reads the reader's packs and the shared ones together. */
const subscribedPackIds = cache(async (userId: string): Promise<string[]> => {
  const rows = await db
    .select({ packId: videoPackSubscriptions.packId })
    .from(videoPackSubscriptions)
    .where(eq(videoPackSubscriptions.userId, userId));
  return rows.map((row) => row.packId);
});

/**
 * The reader's packs: the ones they own, then the shared ones they subscribed
 * to. A pack its owner stopped sharing drops out of its subscribers' lists
 * without their subscription being deleted, so sharing it again brings it back.
 */
export async function listMyVideoPacks(userId: string): Promise<VideoPack[]> {
  const subscribed = await subscribedPackIds(userId);
  const rows = await db
    .select()
    .from(videoPacks)
    .where(
      or(
        eq(videoPacks.ownerUserId, userId),
        subscribed.length > 0
          ? and(inArray(videoPacks.id, subscribed), eq(videoPacks.isShared, true), ne(videoPacks.ownerUserId, userId))
          : undefined
      )
    )
    .orderBy(asc(videoPacks.name));
  const shaped = await shape(rows, userId, new Set(subscribed));
  return [...shaped.filter((pack) => pack.role === "owner"), ...shaped.filter((pack) => pack.role !== "owner")];
}

/** Packs others share that the reader has not subscribed to, with something in them. */
export async function listSharedVideoPacks(userId: string): Promise<VideoPack[]> {
  const subscribed = await subscribedPackIds(userId);
  const rows = await db
    .select()
    .from(videoPacks)
    .where(
      and(
        eq(videoPacks.isShared, true),
        ne(videoPacks.ownerUserId, userId),
        subscribed.length > 0 ? notInArray(videoPacks.id, subscribed) : undefined
      )
    )
    .orderBy(asc(videoPacks.name));
  return (await shape(rows, userId, new Set())).filter((pack) => pack.channels.length > 0 || pack.videos.length > 0);
}

/**
 * The latest videos of every channel in `packs` and the videos added to them
 * by hand, newest first, each naming the packs it shows in. A video added by
 * hand is dated the day it was added, also when a channel's feed has it too:
 * putting it in a pack is what the reader did last.
 */
export async function videosOfPacks(packs: VideoPack[]): Promise<Pick<VideosOverview, "videos" | "unavailable">> {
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
  const { videos } = await videosOfPacks(await listMyVideoPacks(userId));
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
