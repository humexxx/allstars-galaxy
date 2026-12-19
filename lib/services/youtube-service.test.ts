import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Refusal } from "@/lib/errors/refusal";

import { resolveChannel, resolveVideo } from "./youtube-service";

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
    expect([...new Set(asked())]).toEqual([ID_PAGE_URL, FEED_URL]);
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

describe("resolveVideo", () => {
  const VIDEO = "dQw4w9WgXcQ";
  const WATCH_LINK = `https://www.youtube.com/watch?v=${VIDEO}`;
  const SHORTS_URL = `https://www.youtube.com/shorts/${VIDEO}`;
  const OEMBED_URL = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(WATCH_LINK)}`;
  const FOUND = { status: 200, body: JSON.stringify({ title: "100 seconds of tests", author_name: "Fireship", type: "video" }) };
  // What YouTube answers at /shorts/<id>: the page for a Short, a way on to /watch for anything else.
  const A_SHORT = { status: 200, body: "" };
  const NOT_A_SHORT = { status: 303, body: "" };

  it("looks the video up by its id and saves the name YouTube gives it and its channel", async () => {
    serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: NOT_A_SHORT });

    await expect(resolveVideo(WATCH_LINK)).resolves.toEqual({
      videoId: VIDEO,
      title: "100 seconds of tests",
      channelTitle: "Fireship",
      isShort: false,
    });
    expect(asked()).toEqual([OEMBED_URL, SHORTS_URL]);
  });

  it.each([
    ["a share link", `  https://youtu.be/${VIDEO}?si=abc `],
    ["a link with more in it", `m.youtube.com/watch?list=PL123&v=${VIDEO}&t=42s`],
    ["a YouTube Music link", `https://music.youtube.com/watch?v=${VIDEO}`],
  ])("asks youtube.com for the id %s names, never the pasted address", async (_what, input) => {
    serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: NOT_A_SHORT });

    await expect(resolveVideo(input)).resolves.toMatchObject({ videoId: VIDEO });
    expect(asked()).toEqual([OEMBED_URL, SHORTS_URL]);
  });

  it("asks whether it is a Short without following YouTube's redirect, which would always end in a page", async () => {
    serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: NOT_A_SHORT });

    await resolveVideo(WATCH_LINK);

    const [, init] = fetchMock.mock.calls.find(([url]) => url === SHORTS_URL) ?? [];
    expect(init).toMatchObject({ method: "HEAD", redirect: "manual" });
  });

  it("marks a Short pasted as a plain watch link", async () => {
    serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: A_SHORT });

    await expect(resolveVideo(WATCH_LINK)).resolves.toMatchObject({ isShort: true });
  });

  it.each([301, 302, 303, 307])("does not believe a /shorts/ link YouTube sends on to /watch (%i)", async (status) => {
    serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: { status, body: "" } });

    await expect(resolveVideo(SHORTS_URL)).resolves.toMatchObject({ videoId: VIDEO, isShort: false });
  });

  describe("when YouTube does not say whether it is a Short", () => {
    it.each([404, 429, 500])("goes by the link's own shape on a %i", async (status) => {
      serve({ [OEMBED_URL]: FOUND, [SHORTS_URL]: { status, body: "" } });

      await expect(resolveVideo(SHORTS_URL)).resolves.toMatchObject({ isShort: true });
      await expect(resolveVideo(WATCH_LINK)).resolves.toMatchObject({ isShort: false });
      await expect(resolveVideo(`https://youtu.be/${VIDEO}`)).resolves.toMatchObject({ isShort: false });
    });

    it("goes by the link's own shape when the question cannot be asked, and still saves the video", async () => {
      fetchMock.mockImplementation(async (url) => {
        if (url === SHORTS_URL) throw new TypeError("fetch failed");
        return new Response(FOUND.body, { status: 200 });
      });

      await expect(resolveVideo(SHORTS_URL)).resolves.toEqual({
        videoId: VIDEO,
        title: "100 seconds of tests",
        channelTitle: "Fireship",
        isShort: true,
      });
      await expect(resolveVideo(WATCH_LINK)).resolves.toMatchObject({ isShort: false });
    });
  });

  it.each([
    ["a link to another site", `https://evil.example/watch?v=${VIDEO}`],
    ["an internal address", `http://169.254.169.254/watch?v=${VIDEO}`],
    ["a channel", "https://www.youtube.com/@fireship"],
    ["text that names no video", "fireship in 100 seconds"],
  ])("refuses %s without fetching anything", async (_what, input) => {
    const refused = resolveVideo(input);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/not a YouTube video link/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 404])("refuses a video YouTube answers %i for: private, removed or never there", async (status) => {
    serve({ [OEMBED_URL]: { status, body: "Not Found" }, [SHORTS_URL]: A_SHORT });

    const refused = resolveVideo(WATCH_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube has no public video there/);
    expect(asked()).toEqual([OEMBED_URL]);
  });

  it.each([429, 500, 503])("says YouTube did not answer on a %i, not that the video is gone", async (status) => {
    serve({ [OEMBED_URL]: { status, body: "" }, [SHORTS_URL]: A_SHORT });

    const refused = resolveVideo(WATCH_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube did not answer/);
    // Asked again before giving up, and never past the lookup.
    expect(asked()).toEqual(Array.from({ length: 6 }, () => OEMBED_URL));
  });

  it("asks again when YouTube answers 503, and takes the answer that comes", async () => {
    let failures = 2;
    fetchMock.mockImplementation(async (url: string) => {
      if (url === OEMBED_URL && failures-- > 0) return new Response("", { status: 503 });
      const answer = url === OEMBED_URL ? FOUND : NOT_A_SHORT;
      return new Response(answer.body, { status: answer.status });
    });

    await expect(resolveVideo(WATCH_LINK)).resolves.toMatchObject({ videoId: VIDEO, title: "100 seconds of tests" });
    expect(asked().filter((url) => url === OEMBED_URL)).toHaveLength(3);
  });

  it("says YouTube did not answer when it cannot be reached at all", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const refused = resolveVideo(WATCH_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube did not answer/);
  });

  it("says YouTube did not answer when its answer is a page and not the video's record", async () => {
    serve({ [OEMBED_URL]: { status: 200, body: "<html>Before you continue to YouTube</html>" }, [SHORTS_URL]: A_SHORT });

    const refused = resolveVideo(WATCH_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube did not answer/);
    expect(asked()).toEqual([OEMBED_URL]);
  });

  it.each([
    ["no title", { author_name: "Fireship" }],
    ["a blank title", { title: "   ", author_name: "Fireship" }],
    ["a title that is not text", { title: 42, author_name: "Fireship" }],
    ["nothing", null],
  ])("refuses a record with %s: a video is never saved nameless", async (_what, record) => {
    serve({ [OEMBED_URL]: { status: 200, body: JSON.stringify(record) }, [SHORTS_URL]: A_SHORT });

    const refused = resolveVideo(WATCH_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/YouTube has no public video there/);
  });

  it.each([
    ["missing", {}],
    ["blank", { author_name: "  " }],
    ["not text", { author_name: 7 }],
  ])("names the channel 'YouTube' when its name is %s", async (_what, author) => {
    serve({ [OEMBED_URL]: { status: 200, body: JSON.stringify({ title: "Untitled", ...author }) }, [SHORTS_URL]: NOT_A_SHORT });

    await expect(resolveVideo(WATCH_LINK)).resolves.toMatchObject({ title: "Untitled", channelTitle: "YouTube" });
  });

  it("trims what YouTube sends and cuts it to what the pack stores", async () => {
    const record = { title: `  ${"t".repeat(400)}  `, author_name: `  ${"a".repeat(200)} ` };
    serve({ [OEMBED_URL]: { status: 200, body: JSON.stringify(record) }, [SHORTS_URL]: NOT_A_SHORT });

    const video = await resolveVideo(WATCH_LINK);

    expect(video.title).toBe("t".repeat(300));
    expect(video.channelTitle).toBe("a".repeat(120));
  });
});
