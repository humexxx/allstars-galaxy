import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Refusal } from "@/lib/errors/refusal";

import { resolveChannel } from "./youtube-service";

const CHANNEL_ID = "UCsBjURrPoezykLs9EqgamOA";
const PAGE_URL = "https://www.youtube.com/@fireship";
const ID_PAGE_URL = `https://www.youtube.com/channel/${CHANNEL_ID}`;
const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const AVATAR = "https://yt3.googleusercontent.com/fireship=s900";

const PAGE = `<html><head>
<meta property="og:image" content="${AVATAR}">
<link rel="alternate" type="application/rss+xml" title="RSS" href="https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}">
</head></html>`;

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}"/>
 <title>Fireship</title>
 <link rel="alternate" href="https://www.youtube.com/channel/${CHANNEL_ID}"/>
 <entry>
  <yt:videoId>dQw4w9WgXcQ</yt:videoId>
  <title>100 seconds of tests</title>
  <published>2026-12-17T15:00:00+00:00</published>
 </entry>
</feed>`;

type Reply = { status: number; body: string };

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

/** Answers each address from `replies`; an address not listed is a 404. */
function serve(replies: Record<string, Reply>): void {
  fetchMock.mockImplementation(async (url) => {
    const reply = replies[url] ?? { status: 404, body: "" };
    return new Response(reply.body, { status: reply.status });
  });
}

function asked(): string[] {
  return fetchMock.mock.calls.map(([url]) => url);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveChannel", () => {
  it("looks a handle up on its page, then reads the channel's name from its feed", async () => {
    serve({ [PAGE_URL]: { status: 200, body: PAGE }, [FEED_URL]: { status: 200, body: FEED } });

    await expect(resolveChannel("@fireship")).resolves.toEqual({
      channelId: CHANNEL_ID,
      title: "Fireship",
      handle: "@fireship",
      avatarUrl: AVATAR,
    });
    expect(asked()).toEqual([PAGE_URL, FEED_URL]);
  });

  it("reads the handle out of a pasted youtube.com link", async () => {
    serve({ [PAGE_URL]: { status: 200, body: PAGE }, [FEED_URL]: { status: 200, body: FEED } });

    const channel = await resolveChannel("  https://www.youtube.com/@fireship/videos ");

    expect(channel.handle).toBe("@fireship");
    expect(asked()).toEqual([PAGE_URL, FEED_URL]);
  });

  it("refuses a link to another site without fetching it", async () => {
    const refused = resolveChannel("https://evil.example/@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/not a YouTube channel/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses text that names no channel without fetching anything", async () => {
    await expect(resolveChannel("fireship videos")).rejects.toThrow(Refusal);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a handle whose page fails, and never guesses a feed", async () => {
    serve({ [FEED_URL]: { status: 200, body: FEED } });

    const refused = resolveChannel("@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube has no channel there/);
    expect(asked()).toEqual([PAGE_URL]);
  });

  it("refuses a handle whose page cannot be reached at all", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    await expect(resolveChannel("@fireship")).rejects.toThrow(Refusal);
  });

  it("refuses a handle whose page names no channel", async () => {
    serve({ [PAGE_URL]: { status: 200, body: "<html>Before you continue to YouTube</html>" } });

    const refused = resolveChannel("@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    expect(asked()).toEqual([PAGE_URL]);
  });

  it("still resolves an id from its feed when its page fails", async () => {
    serve({ [ID_PAGE_URL]: { status: 500, body: "" }, [FEED_URL]: { status: 200, body: FEED } });

    await expect(resolveChannel(CHANNEL_ID)).resolves.toEqual({
      channelId: CHANNEL_ID,
      title: "Fireship",
      handle: null,
      avatarUrl: null,
    });
    expect(asked()).toEqual([ID_PAGE_URL, FEED_URL]);
  });

  it("takes an id's picture from its page when the page loads", async () => {
    serve({ [ID_PAGE_URL]: { status: 200, body: PAGE }, [FEED_URL]: { status: 200, body: FEED } });

    const channel = await resolveChannel(`youtube.com/channel/${CHANNEL_ID}`);

    expect(channel).toMatchObject({ channelId: CHANNEL_ID, handle: null, avatarUrl: AVATAR });
  });

  it("refuses a channel whose feed cannot be read: its videos could never be listed", async () => {
    serve({ [PAGE_URL]: { status: 200, body: PAGE }, [FEED_URL]: { status: 404, body: "" } });

    const refused = resolveChannel("@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube has no channel there/);
  });

  it("refuses a channel whose feed is not a feed", async () => {
    serve({ [PAGE_URL]: { status: 200, body: PAGE }, [FEED_URL]: { status: 200, body: "<html></html>" } });

    await expect(resolveChannel("@fireship")).rejects.toThrow(Refusal);
  });
});
