import "server-only";

import { Refusal } from "@/lib/errors/refusal";
import {
  mergeChannelVideos,
  parseChannelFeed,
  parseChannelPage,
  parseChannelRef,
  parseFeedVideos,
  type ChannelFeed,
  type FeedVideo,
} from "@/lib/videos/youtube-parse";
import type { VideoChannel } from "@/types/videos";

import { cachedFeed, upstreamSignal } from "./upstream";

// YouTube turns a bare client away from a channel's page with a consent wall.
const BROWSER = {
  "User-Agent": "Mozilla/5.0 (compatible; AllstarsGalaxy/1.0)",
  "Accept-Language": "en",
};

/** YouTube said the address holds nothing, as opposed to not answering. */
class NotOnYouTube extends Error {}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { headers: BROWSER, signal: upstreamSignal(), cache: "no-store" });
  if (response.status === 404) throw new NotOnYouTube(url);
  if (!response.ok) throw new Error(`YouTube ${response.status} for ${url}`);
  return response.text();
}

const FEED = "https://www.youtube.com/feeds/videos.xml";

/** One of the lists YouTube keeps per channel: `UUSH` its Shorts, `UULF` its full videos. A channel with none has no list. */
async function fetchChannelList(prefix: "UUSH" | "UULF", channelId: string): Promise<FeedVideo[]> {
  try {
    return parseFeedVideos(await fetchText(`${FEED}?playlist_id=${prefix}${channelId.slice(2)}`));
  } catch {
    return [];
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
