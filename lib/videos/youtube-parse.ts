import { decodeEntities } from "@/lib/utils/html";

/** What a reader pasted, read as the one channel it names; null when it names none. */
export type ChannelRef = { kind: "id"; id: string } | { kind: "handle"; handle: string };

const CHANNEL_ID = /^UC[\w-]{22}$/;
const HANDLE = /^[\w.-]{3,30}$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

/**
 * A channel's id, its @handle, or its address on youtube.com. Nothing else is
 * followed: the answer decides which address the server asks, so a link to
 * any other host is refused here and not fetched.
 */
export function parseChannelRef(input: string): ChannelRef | null {
  const text = input.trim();
  if (CHANNEL_ID.test(text)) return { kind: "id", id: text };
  if (text.startsWith("@")) return HANDLE.test(text.slice(1)) ? { kind: "handle", handle: text.slice(1) } : null;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const [first, second] = url.pathname.split("/").filter(Boolean);
  if (first?.startsWith("@")) {
    const handle = first.slice(1);
    return HANDLE.test(handle) ? { kind: "handle", handle } : null;
  }
  if (first === "channel" && second && CHANNEL_ID.test(second)) return { kind: "id", id: second };
  return null;
}

/** A single video, and whether its address already says it is a Short. */
export type VideoRef = { id: string; short: boolean };

const VIDEO_ID = /^[\w-]{11}$/;

/**
 * The one video a pasted address names: a watch, share (youtu.be), Shorts,
 * live or embed link. Like a channel, only YouTube's own hosts are read.
 */
export function parseVideoRef(input: string): VideoRef | null {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const [first, second] = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (host === "youtu.be") id = first;
  else if (!YOUTUBE_HOSTS.has(host) && host !== "music.youtube.com") return null;
  else if (first === "watch") id = url.searchParams.get("v");
  else if (first === "shorts" || first === "live" || first === "embed") id = second;
  if (!id || !VIDEO_ID.test(id)) return null;
  return { id, short: host !== "youtu.be" && first === "shorts" };
}

export type FeedVideo = { id: string; title: string; publishedAt: string; thumbnailUrl: string; isShort: boolean };
export type ChannelFeed = { channelId: string; title: string; videos: FeedVideo[] };

function tag(xml: string, name: string): string | undefined {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? decodeEntities(match[1].trim()) : undefined;
}

/** The uploads in any of YouTube's Atom feeds (a channel's, or one of its lists), newest first. */
export function parseFeedVideos(xml: string): FeedVideo[] {
  return xml.split("<entry>").slice(1).flatMap((entry): FeedVideo[] => {
    const id = tag(entry, "yt:videoId");
    const name = tag(entry, "title");
    const publishedAt = tag(entry, "published");
    if (!id || !name || !publishedAt || !/^[\w-]{6,20}$/.test(id) || Number.isNaN(Date.parse(publishedAt))) return [];
    return [
      {
        id,
        title: name,
        publishedAt: new Date(publishedAt).toISOString(),
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        isShort: false,
      },
    ];
  });
}

/** YouTube's Atom feed of a channel: its name and its latest uploads, newest first. */
export function parseChannelFeed(xml: string): ChannelFeed | null {
  const head = xml.split("<entry>")[0];
  const channelId = /<link rel="alternate" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(head)?.[1];
  const title = tag(head, "title");
  if (!channelId || !title) return null;
  return { channelId, title, videos: parseFeedVideos(xml) };
}

/**
 * A channel's uploads with its Shorts told apart. The channel's own feed
 * mixes both and says which is which nowhere; YouTube also publishes a list
 * of only its Shorts and one of only its full videos. Every video in the
 * Shorts list is a Short; the full list tops the feed up, so a channel that
 * posts ten Shorts a day still shows its last videos.
 */
export function mergeChannelVideos(feed: FeedVideo[], full: FeedVideo[], shorts: FeedVideo[]): FeedVideo[] {
  const short = new Set(shorts.map((video) => video.id));
  const byId = new Map<string, FeedVideo>();
  for (const video of [...feed, ...full, ...shorts]) {
    if (!byId.has(video.id)) byId.set(video.id, { ...video, isShort: short.has(video.id) });
  }
  return [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** From a channel's page: the id its feed is asked by, and its picture. */
export function parseChannelPage(html: string): { channelId: string; avatarUrl: string | null } | null {
  const channelId = /feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/.exec(html)?.[1];
  if (!channelId) return null;
  const avatar = /<meta property="og:image" content="(https:\/\/yt3\.[a-z.]+\/[^"]*)"/.exec(html)?.[1];
  return { channelId, avatarUrl: avatar ? decodeEntities(avatar) : null };
}
