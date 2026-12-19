import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  mergeChannelVideos,
  parseChannelFeed,
  parseChannelPage,
  parseChannelRef,
  parseFeedVideos,
  parseVideoRef,
  type FeedVideo,
} from "./youtube-parse";

const ID = "UCsBjURrPoezykLs9EqgamOA";
const feedXml = readFileSync(join(__dirname, "__fixtures__/channel-feed.xml"), "utf8");

describe("parseChannelRef", () => {
  it.each([
    ["@Fireship", { kind: "handle", handle: "Fireship" }],
    ["  @fire.ship-1 ", { kind: "handle", handle: "fire.ship-1" }],
    ["https://www.youtube.com/@Fireship", { kind: "handle", handle: "Fireship" }],
    ["youtube.com/@Fireship/videos", { kind: "handle", handle: "Fireship" }],
    ["https://m.youtube.com/@Fireship?si=abc", { kind: "handle", handle: "Fireship" }],
    [ID, { kind: "id", id: ID }],
    [`https://www.youtube.com/channel/${ID}`, { kind: "id", id: ID }],
  ])("reads %s", (input, expected) => {
    expect(parseChannelRef(input)).toEqual(expected);
  });

  it.each([
    ["a video", "https://www.youtube.com/watch?v=I0wufgGa6VI"],
    ["another host", "https://evil.example/@Fireship"],
    ["a host that only ends like YouTube", "https://notyoutube.com/@Fireship"],
    ["a host with YouTube as a subdomain", "https://youtube.com.evil.example/@Fireship"],
    ["an internal address", "http://169.254.169.254/latest/meta-data"],
    ["a handle with a path in it", "@fire/../ship"],
    ["a bare word", "fireship"],
    ["a legacy custom address", "https://www.youtube.com/c/Fireship"],
    ["nothing", "   "],
  ])("refuses %s", (_what, input) => {
    expect(parseChannelRef(input)).toBeNull();
  });
});

describe("parseVideoRef", () => {
  const VIDEO = "dQw4w9WgXcQ";

  it.each([
    ["a watch link", `https://www.youtube.com/watch?v=${VIDEO}`, false],
    ["a watch link without its scheme", `youtube.com/watch?v=${VIDEO}&t=42s`, false],
    ["a watch link whose id is not the first parameter", `https://m.youtube.com/watch?feature=share&v=${VIDEO}`, false],
    ["a link pasted in capitals, with spaces around it", `  HTTPS://WWW.YOUTUBE.COM/watch?v=${VIDEO} `, false],
    ["a share link", `https://youtu.be/${VIDEO}?si=abc`, false],
    ["a Shorts link", `https://www.youtube.com/shorts/${VIDEO}`, true],
    ["a Shorts link with a share tag", `youtube.com/shorts/${VIDEO}?feature=share`, true],
    ["a live link", `https://www.youtube.com/live/${VIDEO}`, false],
    ["an embed link", `https://www.youtube.com/embed/${VIDEO}`, false],
    ["a YouTube Music link", `https://music.youtube.com/watch?v=${VIDEO}`, false],
  ])("reads %s", (_what, input, short) => {
    expect(parseVideoRef(input)).toEqual({ id: VIDEO, short });
  });

  it("keeps the dash and underscore an id may hold", () => {
    expect(parseVideoRef("https://youtu.be/a-b_c1234XY")).toEqual({ id: "a-b_c1234XY", short: false });
  });

  it.each([
    ["a channel's handle link", "https://www.youtube.com/@Fireship"],
    ["a channel's id link", "https://www.youtube.com/channel/UCsBjURrPoezykLs9EqgamOA"],
    ["a playlist", "https://www.youtube.com/playlist?list=PL0vfts4VzfNiI1BsIK5u7LpPaIDKMJIDN"],
    ["another host", `https://evil.example/watch?v=${VIDEO}`],
    ["another video site", "https://vimeo.com/76979871234"],
    ["a host that only ends like YouTube", `https://notyoutube.com/watch?v=${VIDEO}`],
    ["a host with YouTube as a subdomain", `https://youtube.com.evil.example/watch?v=${VIDEO}`],
    ["a host with the share host as a subdomain", `https://youtu.be.evil.example/${VIDEO}`],
    ["an internal address", `http://169.254.169.254/watch?v=${VIDEO}`],
    ["a watch link with no id", "https://www.youtube.com/watch"],
    ["an id one character short", "https://www.youtube.com/watch?v=dQw4w9WgXc"],
    ["an id one character long", "https://youtu.be/dQw4w9WgXcQQ"],
    ["an id with a character no id has", "https://www.youtube.com/watch?v=dQw4w9WgXc%22"],
    ["a Shorts link with no id", "https://www.youtube.com/shorts/"],
    ["a share link with no id", "https://youtu.be/"],
    ["nothing", "   "],
  ])("refuses %s", (_what, input) => {
    expect(parseVideoRef(input)).toBeNull();
  });
});

describe("parseChannelFeed", () => {
  it("reads the channel and its uploads from YouTube's feed", () => {
    const feed = parseChannelFeed(feedXml);
    expect(feed?.channelId).toBe(ID);
    expect(feed?.title).toBe("Fireship");
    expect(feed?.videos).toHaveLength(2);
    const [first] = feed!.videos;
    expect(first.id).toMatch(/^[\w-]{11}$/);
    expect(first.title.length).toBeGreaterThan(0);
    expect(first.publishedAt).toBe(new Date(first.publishedAt).toISOString());
    expect(first.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${first.id}/mqdefault.jpg`);
  });

  it("decodes entities in a title", () => {
    const xml = feedXml.replace(/<entry>([\s\S]*?)<title>[^<]*<\/title>/, "<entry>$1<title>Rock &amp; roll &#39;26</title>");
    expect(parseChannelFeed(xml)?.videos[0].title).toBe("Rock & roll '26");
  });

  it("drops an entry with an id that could not be a video's", () => {
    const xml = feedXml.replace(/<yt:videoId>[^<]*<\/yt:videoId>/, '<yt:videoId>x"onerror=</yt:videoId>');
    expect(parseChannelFeed(xml)?.videos).toHaveLength(1);
  });

  it("is null for a page that is not a feed", () => {
    expect(parseChannelFeed("<html><title>Not found</title></html>")).toBeNull();
  });
});

describe("parseChannelPage", () => {
  it("finds the id and the picture", () => {
    const html = `<link rel="alternate" href="https://www.youtube.com/feeds/videos.xml?channel_id=${ID}"><meta property="og:image" content="https://yt3.googleusercontent.com/abc=s900&amp;x">`;
    expect(parseChannelPage(html)).toEqual({ channelId: ID, avatarUrl: "https://yt3.googleusercontent.com/abc=s900&x" });
  });

  it("leaves out a picture that is not on YouTube's own host", () => {
    const html = `feeds/videos.xml?channel_id=${ID} <meta property="og:image" content="https://evil.example/a.png">`;
    expect(parseChannelPage(html)).toEqual({ channelId: ID, avatarUrl: null });
  });

  it("is null for a page with no channel", () => {
    expect(parseChannelPage("<html>consent</html>")).toBeNull();
  });
});

describe("mergeChannelVideos", () => {
  const v = (id: string, publishedAt: string): FeedVideo => ({ id, title: id, publishedAt, thumbnailUrl: "", isShort: false });

  it("marks what the Shorts list holds, tops the feed up from the full list, newest first, once each", () => {
    const feed = [v("short-new", "2026-12-18T10:00:00.000Z"), v("full-new", "2026-12-17T10:00:00.000Z")];
    const full = [v("full-new", "2026-12-17T10:00:00.000Z"), v("full-old", "2026-11-01T10:00:00.000Z")];
    const shorts = [v("short-new", "2026-12-18T10:00:00.000Z"), v("short-old", "2026-12-01T10:00:00.000Z")];
    expect(mergeChannelVideos(feed, full, shorts).map((video) => [video.id, video.isShort])).toEqual([
      ["short-new", true],
      ["full-new", false],
      ["short-old", true],
      ["full-old", false],
    ]);
  });

  it("leaves a channel with no lists as its feed", () => {
    const feed = [v("a", "2026-12-18T10:00:00.000Z")];
    expect(mergeChannelVideos(feed, [], [])).toEqual(feed);
  });
});

describe("parseFeedVideos", () => {
  it("reads the entries of a list feed, which has no channel head", () => {
    const list = feedXml.replace(/<link rel="alternate" href="https:\/\/www\.youtube\.com\/channel\/[^"]*"\/>/, "");
    expect(parseChannelFeed(list)).toBeNull();
    expect(parseFeedVideos(list)).toHaveLength(2);
  });
});
