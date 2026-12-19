import "server-only";

import { Refusal } from "@/lib/errors/refusal";
import {
  mergeChannelVideos,
  parseChannelFeed,
  parseChannelPage,
  parseChannelRef,
  parseFeedVideos,
  parseVideoRef,
  type ChannelFeed,
  type FeedVideo,
} from "@/lib/videos/youtube-parse";
import type { PackVideo, VideoChannel } from "@/types/videos";

import { cachedFeed, upstreamSignal } from "./upstream";

// YouTube turns a bare client away from a channel's page with a consent wall.
const BROWSER = {
  "User-Agent": "Mozilla/5.0 (compatible; AllstarsGalaxy/1.0)",
  "Accept-Language": "en",
};

/** YouTube said the address holds nothing, as opposed to not answering. */
class NotOnYouTube extends Error {}

/**
 * YouTube's feed hosts have spells of answering 503 to more than half of all
 * requests, each one independent of the last: the same address asked again a
 * moment later is served. So a 5xx, a 429 or a dropped connection is asked
 * again, a few times, before it counts as no answer. Anything else is final.
 */
const RETRY_AFTER_MS = [150, 300, 600, 1_000, 1_500];

async function askYouTube(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt === RETRY_AFTER_MS.length;
    try {
      const response = await fetch(url, { headers: BROWSER, signal: upstreamSignal(), cache: "no-store", ...init });
      if (last || (response.status < 500 && response.status !== 429)) return response;
    } catch (error) {
      if (last) throw error;
    }
    // Tests answer at once; waiting there would only slow them.
    await new Promise((resolve) => setTimeout(resolve, process.env.VITEST ? 0 : RETRY_AFTER_MS[attempt]));
  }
}

async function fetchText(url: string): Promise<string> {
  const response = await askYouTube(url);
  if (response.status === 404) throw new NotOnYouTube(url);
  if (!response.ok) throw new Error(`YouTube ${response.status} for ${url}`);
  return response.text();
}

const FEED = "https://www.youtube.com/feeds/videos.xml";

/**
 * One of the lists YouTube keeps per channel: `UUSH` its Shorts, `UULF` its
 * full videos. A channel with none has no list, which YouTube says with a
 * 404. Any other failure fails the whole read: stored as "no Shorts", it
 * would file every Short under videos for half an hour.
 */
async function fetchChannelList(prefix: "UUSH" | "UULF", channelId: string): Promise<FeedVideo[]> {
  try {
    return parseFeedVideos(await fetchText(`${FEED}?playlist_id=${prefix}${channelId.slice(2)}`));
  } catch (error) {
    if (error instanceof NotOnYouTube) return [];
    throw error;
  }
}

/** The channel's own feed alone: enough to know it exists and what it is called. */
async function fetchChannelHead(channelId: string): Promise<ChannelFeed> {
  const feed = parseChannelFeed(await fetchText(`${FEED}?channel_id=${channelId}`));
  if (!feed) throw new Error(`YouTube feed for ${channelId} could not be read`);
  return feed;
}

async function fetchChannelFeed(channelId: string): Promise<ChannelFeed> {
  const [xml, full, shorts] = await Promise.all([
    fetchText(`${FEED}?channel_id=${channelId}`),
    fetchChannelList("UULF", channelId),
    fetchChannelList("UUSH", channelId),
  ]);
  const feed = parseChannelFeed(xml);
  if (!feed) throw new Error(`YouTube feed for ${channelId} could not be read`);
  return { ...feed, videos: mergeChannelVideos(feed.videos, full, shorts) };
}

/**
 * A channel's latest uploads, from the public feed YouTube publishes for every
 * channel: no key, no account, about fifteen videos and fifteen Shorts. Half
 * an hour: a daily channel is never more than that behind, and a pack of
 * twenty costs sixty requests at most twice an hour however many open it.
 *
 * Null when it has never loaded; a failed refresh keeps the last list.
 */
export const getChannelFeed = cachedFeed<[string], ChannelFeed | null>(
  "youtube channel",
  fetchChannelFeed,
  () => null,
  ["youtube:channel-feed:v2"],
  { revalidate: 1_800 }
);

const NOT_A_CHANNEL = "That is not a YouTube channel. Paste its link (youtube.com/@name) or its @handle.";
const NOT_FOUND = "YouTube has no channel there. Check the link or the @handle.";
const NO_ANSWER = "YouTube did not answer. Try again in a moment.";

/**
 * The channel a reader pasted, looked up on YouTube: the id comes from its
 * page when a handle was given, and its name from its own feed, which also
 * proves the feed can be read before the channel is saved.
 */
export async function resolveChannel(input: string): Promise<VideoChannel> {
  const ref = parseChannelRef(input);
  if (!ref) throw new Refusal(NOT_A_CHANNEL);

  let page: ReturnType<typeof parseChannelPage> = null;
  try {
    page = parseChannelPage(
      await fetchText(
        ref.kind === "handle"
          ? `https://www.youtube.com/@${encodeURIComponent(ref.handle)}`
          : `https://www.youtube.com/channel/${ref.id}`
      )
    );
  } catch (error) {
    // A handle has no other way to its id; an id still has its feed below.
    if (ref.kind === "handle") throw new Refusal(error instanceof NotOnYouTube ? NOT_FOUND : NO_ANSWER);
  }
  const channelId = ref.kind === "id" ? ref.id : page?.channelId;
  if (!channelId) throw new Refusal(NOT_FOUND);

  let feed: ChannelFeed;
  try {
    feed = await fetchChannelHead(channelId);
  } catch (error) {
    throw new Refusal(error instanceof NotOnYouTube ? NOT_FOUND : NO_ANSWER);
  }
  return {
    channelId,
    title: feed.title,
    handle: ref.kind === "handle" ? `@${ref.handle}` : null,
    avatarUrl: page?.avatarUrl ?? null,
  };
}

const NOT_A_VIDEO = "That is not a YouTube video link.";
const NO_VIDEO = "YouTube has no public video there. Check the link.";

/** YouTube sends a Short's address to its page and anything else on to `/watch`. */
async function isShortOnYouTube(id: string, hint: boolean): Promise<boolean> {
  try {
    const response = await askYouTube(`https://www.youtube.com/shorts/${id}`, { method: "HEAD", redirect: "manual" });
    if (response.status === 200) return true;
    if (response.status >= 300 && response.status < 400) {
      // On to `/watch` is the answer; a hop anywhere else (a consent page) says nothing.
      const to = response.headers?.get("location");
      return to && !to.includes("/watch") ? hint : false;
    }
    return hint;
  } catch {
    return hint;
  }
}

/**
 * The video a reader pasted, looked up through YouTube's public oEmbed
 * answer: its title and its channel's name, with no key. A private or
 * removed video has none, so it is never saved.
 */
export async function resolveVideo(input: string): Promise<Omit<PackVideo, "addedAt">> {
  const ref = parseVideoRef(input);
  if (!ref) throw new Refusal(NOT_A_VIDEO);

  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${ref.id}`);
  let response: Response;
  try {
    response = await askYouTube(`https://www.youtube.com/oembed?format=json&url=${watch}`);
  } catch {
    throw new Refusal(NO_ANSWER);
  }
  if (response.status >= 400 && response.status < 500 && response.status !== 429) throw new Refusal(NO_VIDEO);
  if (!response.ok) throw new Refusal(NO_ANSWER);

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Refusal(NO_ANSWER);
  }
  const { title, author_name: author } = (body ?? {}) as { title?: unknown; author_name?: unknown };
  if (typeof title !== "string" || !title.trim()) throw new Refusal(NO_VIDEO);
  return {
    videoId: ref.id,
    title: title.trim().slice(0, 300),
    channelTitle: typeof author === "string" && author.trim() ? author.trim().slice(0, 120) : "YouTube",
    isShort: await isShortOnYouTube(ref.id, ref.short),
  };
}
