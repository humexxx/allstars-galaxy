import type { FeedVideo } from "@/lib/videos/youtube-parse";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Op = "select" | "insert" | "update" | "delete";
type Call = { op: Op; table: unknown; fields?: Record<string, unknown>; joins?: { table: unknown; on: SQL }[]; where?: SQL; order?: SQL; values?: unknown; set?: unknown; conflictTarget?: unknown };

// Every statement the service sends is recorded, and answered from the rows
// queued for its verb and table (nothing queued = no rows).
const { calls, answers, start } = vi.hoisted(() => {
  const calls: Call[] = [];
  const answers = new Map<string, Map<unknown, unknown[][]>>();
  function start(op: Op, table?: unknown, fields?: Record<string, unknown>): Record<string, unknown> {
    const call: Call = { op, table, fields };
    calls.push(call);
    const chain: Record<string, unknown> = {};
    for (const step of ["groupBy", "limit", "returning"]) chain[step] = () => chain;
    chain.orderBy = (order: SQL) => {
      call.order = order;
      return chain;
    };
    chain.from = (from: unknown) => {
      call.table = from;
      return chain;
    };
    chain.leftJoin = (joined: unknown, on: SQL) => {
      (call.joins ??= []).push({ table: joined, on });
      return chain;
    };
    chain.where = (condition: SQL) => {
      call.where = condition;
      return chain;
    };
    chain.values = (values: unknown) => {
      call.values = values;
      return chain;
    };
    chain.set = (set: unknown) => {
      call.set = set;
      return chain;
    };
    chain.onConflictDoNothing = (config: { target: unknown }) => {
      call.conflictTarget = config.target;
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(answers.get(op)?.get(call.table)?.shift() ?? []).then(resolve, reject);
    return chain;
  }
  return { calls, answers, start };
});

vi.mock("@/db", () => ({
  db: {
    select: (fields?: Record<string, unknown>) => start("select", undefined, fields),
    insert: (table: unknown) => start("insert", table),
    update: (table: unknown) => start("update", table),
    delete: (table: unknown) => start("delete", table),
  },
}));

vi.mock("./youtube-service", () => ({
  getChannelFeed: vi.fn(),
  resolveChannel: vi.fn(),
  resolveVideo: vi.fn(),
}));

import { users, videoPackChannels, videoPacks, videoPackSubscriptions, videoPackVideos } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import type { PackVideo, VideoChannel, VideoPack } from "@/types/videos";

import {
  addVideoPackChannel,
  addVideoPackVideo,
  createVideoPack,
  deleteVideoPack,
  getDashboardVideos,
  listMyVideoPacks,
  listSharedVideoPacks,
  MAX_CHANNELS_PER_PACK,
  MAX_PACKS,
  MAX_VIDEOS_PER_PACK,
  removeVideoPackChannel,
  removeVideoPackVideo,
  subscribeToVideoPack,
  unsubscribeFromVideoPack,
  updateVideoPack,
  videosOfPacks,
} from "./video-packs-service";
import { getChannelFeed, resolveChannel, resolveVideo } from "./youtube-service";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const PACK = "11111111-1111-4111-8111-111111111111";
const PACK_B = "22222222-2222-4222-8222-222222222222";
const CHANNEL_A = "UCaaaaaaaaaaaaaaaaaaaaaa";
const CHANNEL_B = "UCbbbbbbbbbbbbbbbbbbbbbb";
const CHANNEL_C = "UCcccccccccccccccccccccc";

const DATA = { name: "Dev", description: null, isShared: false };
const FOUND: VideoChannel = { channelId: CHANNEL_A, title: "Fireship", handle: "@fireship", avatarUrl: null };
const VIDEO = "dQw4w9WgXcQ";
const VIDEO_B = "a-b_c1234XY";
const VIDEO_LINK = `https://youtu.be/${VIDEO}`;
const FOUND_VIDEO = { videoId: VIDEO, title: "100 seconds of tests", channelTitle: "Fireship", isShort: false };

function answer(op: Op, table: unknown, rows: unknown[]): void {
  const byTable = answers.get(op) ?? new Map<unknown, unknown[][]>();
  byTable.set(table, [...(byTable.get(table) ?? []), rows]);
  answers.set(op, byTable);
}

function sent(op: Op, table: unknown): Call[] {
  return calls.filter((call) => call.op === op && call.table === table);
}

function rendered(call: Call | undefined): { sql: string; params: unknown[] } {
  if (!call?.where) throw new Error("the statement has no WHERE");
  return new PgDialect().sqlToQuery(call.where);
}

/** The statement names the pack AND its owner: an id alone would reach anybody's pack. */
function expectOwnerScoped(call: Call | undefined, packId: string, userId: string): void {
  const { sql, params } = rendered(call);
  expect(sql).toMatch(/"video_packs"\."id" = \$\d/);
  expect(sql).toMatch(/"video_packs"\."owner_user_id" = \$\d/);
  expect(params).toEqual(expect.arrayContaining([packId, userId]));
}

beforeEach(() => {
  calls.length = 0;
  answers.clear();
  vi.mocked(resolveChannel).mockReset();
  vi.mocked(getChannelFeed).mockReset();
  vi.mocked(resolveVideo).mockReset();
});

describe("createVideoPack", () => {
  it("refuses a pack past the limit and writes nothing", async () => {
    answer("select", videoPacks, [{ count: MAX_PACKS }]);

    const refused = createVideoPack(USER, DATA);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/up to 12 packs/);
    expect(sent("insert", videoPacks)).toHaveLength(0);
  });

  it("creates the last pack the limit allows, owned by the caller", async () => {
    answer("select", videoPacks, [{ count: MAX_PACKS - 1 }]);
    answer("insert", videoPacks, [{ id: PACK }]);

    await expect(createVideoPack(USER, { name: "Dev", description: "Daily", isShared: true })).resolves.toEqual({
      id: PACK,
    });
    expect(sent("insert", videoPacks)[0].values).toEqual({
      ownerUserId: USER,
      name: "Dev",
      description: "Daily",
      isShared: true,
    });
  });

  it("counts only the caller's packs towards the limit", async () => {
    answer("select", videoPacks, [{ count: 0 }]);
    answer("insert", videoPacks, [{ id: PACK }]);

    await createVideoPack(USER, DATA);

    const { sql, params } = rendered(sent("select", videoPacks)[0]);
    expect(sql).toMatch(/"video_packs"\."owner_user_id" = \$1/);
    expect(params).toEqual([USER]);
  });
});

describe("updateVideoPack", () => {
  it("refuses a pack that is not the caller's", async () => {
    const refused = updateVideoPack(PACK, USER, DATA);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("update", videoPacks)[0], PACK, USER);
  });

  it("updates the caller's own pack", async () => {
    answer("update", videoPacks, [{ id: PACK }]);

    await expect(updateVideoPack(PACK, USER, { name: "New", description: null, isShared: true })).resolves.toBeUndefined();
    expect(sent("update", videoPacks)[0].set).toMatchObject({ name: "New", description: null, isShared: true });
  });
});

describe("deleteVideoPack", () => {
  it("refuses a pack that is not the caller's", async () => {
    const refused = deleteVideoPack(PACK, USER);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("delete", videoPacks)[0], PACK, USER);
  });

  it("deletes the caller's own pack", async () => {
    answer("delete", videoPacks, [{ id: PACK }]);

    await expect(deleteVideoPack(PACK, USER)).resolves.toBeUndefined();
  });
});

describe("addVideoPackChannel", () => {
  it("refuses a pack that is not the caller's before asking YouTube or writing", async () => {
    const refused = addVideoPackChannel(PACK, USER, "@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("select", videoPacks)[0], PACK, USER);
    expect(resolveChannel).not.toHaveBeenCalled();
    expect(sent("insert", videoPackChannels)).toHaveLength(0);
  });

  it("refuses a channel past the pack's limit without asking YouTube", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackChannels, [{ count: MAX_CHANNELS_PER_PACK }]);

    const refused = addVideoPackChannel(PACK, USER, "@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/up to 20 channels/);
    expect(resolveChannel).not.toHaveBeenCalled();
    expect(sent("insert", videoPackChannels)).toHaveLength(0);
  });

  it("saves the channel YouTube resolved, in the last slot the limit allows", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackChannels, [{ count: MAX_CHANNELS_PER_PACK - 1 }]);
    answer("insert", videoPackChannels, [{ id: "row" }]);
    vi.mocked(resolveChannel).mockResolvedValue(FOUND);

    await expect(addVideoPackChannel(PACK, USER, "youtube.com/@fireship")).resolves.toEqual(FOUND);

    expect(resolveChannel).toHaveBeenCalledWith("youtube.com/@fireship");
    expect(sent("insert", videoPackChannels)[0].values).toEqual({ packId: PACK, ...FOUND });
    const { params } = rendered(sent("select", videoPackChannels)[0]);
    expect(params).toEqual([PACK]);
  });

  it("refuses a channel already in the pack", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackChannels, [{ count: 1 }]);
    vi.mocked(resolveChannel).mockResolvedValue(FOUND);

    const refused = addVideoPackChannel(PACK, USER, "@fireship");

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Fireship is already in this pack");
    expect(sent("insert", videoPackChannels)[0].conflictTarget).toEqual([
      videoPackChannels.packId,
      videoPackChannels.channelId,
    ]);
  });

  it("passes on YouTube's refusal and saves nothing", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackChannels, [{ count: 0 }]);
    vi.mocked(resolveChannel).mockRejectedValue(new Refusal("YouTube has no channel there."));

    await expect(addVideoPackChannel(PACK, USER, "@nobody")).rejects.toThrow("YouTube has no channel there.");
    expect(sent("insert", videoPackChannels)).toHaveLength(0);
  });
});

describe("removeVideoPackChannel", () => {
  it("refuses a pack that is not the caller's and deletes nothing", async () => {
    const refused = removeVideoPackChannel(PACK, USER, CHANNEL_A);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("select", videoPacks)[0], PACK, USER);
    expect(sent("delete", videoPackChannels)).toHaveLength(0);
  });

  it("removes that channel from that pack only", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);

    await removeVideoPackChannel(PACK, USER, CHANNEL_A);

    const { sql, params } = rendered(sent("delete", videoPackChannels)[0]);
    expect(sql).toMatch(/"pack_id" = \$1 and .*"channel_id" = \$2/);
    expect(params).toEqual([PACK, CHANNEL_A]);
  });
});

describe("addVideoPackVideo", () => {
  it("refuses a pack that is not the caller's before asking YouTube or writing", async () => {
    const refused = addVideoPackVideo(PACK, USER, VIDEO_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("select", videoPacks)[0], PACK, USER);
    expect(resolveVideo).not.toHaveBeenCalled();
    expect(sent("insert", videoPackVideos)).toHaveLength(0);
  });

  it("refuses a video past the pack's limit without asking YouTube", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackVideos, [{ count: MAX_VIDEOS_PER_PACK }]);

    const refused = addVideoPackVideo(PACK, USER, VIDEO_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow(/up to 50 single videos/);
    expect(resolveVideo).not.toHaveBeenCalled();
    expect(sent("insert", videoPackVideos)).toHaveLength(0);
  });

  it("saves the video YouTube resolved, in the last slot the limit allows, and answers with its title", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackVideos, [{ count: MAX_VIDEOS_PER_PACK - 1 }]);
    answer("insert", videoPackVideos, [{ id: "row" }]);
    vi.mocked(resolveVideo).mockResolvedValue(FOUND_VIDEO);

    await expect(addVideoPackVideo(PACK, USER, VIDEO_LINK)).resolves.toEqual({ title: "100 seconds of tests" });

    expect(resolveVideo).toHaveBeenCalledWith(VIDEO_LINK);
    expect(sent("insert", videoPackVideos)).toHaveLength(1);
    expect(sent("insert", videoPackVideos)[0].values).toEqual({ packId: PACK, ...FOUND_VIDEO });
  });

  it("counts only that pack's videos towards the limit", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackVideos, [{ count: 0 }]);
    answer("insert", videoPackVideos, [{ id: "row" }]);
    vi.mocked(resolveVideo).mockResolvedValue(FOUND_VIDEO);

    await addVideoPackVideo(PACK, USER, VIDEO_LINK);

    const { sql, params } = rendered(sent("select", videoPackVideos)[0]);
    expect(sql).toMatch(/"video_pack_videos"\."pack_id" = \$1/);
    expect(params).toEqual([PACK]);
  });

  it("refuses a video already in the pack", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackVideos, [{ count: 1 }]);
    vi.mocked(resolveVideo).mockResolvedValue(FOUND_VIDEO);

    const refused = addVideoPackVideo(PACK, USER, VIDEO_LINK);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("That video is already in this pack");
    expect(sent("insert", videoPackVideos)[0].conflictTarget).toEqual([videoPackVideos.packId, videoPackVideos.videoId]);
  });

  it("passes on YouTube's refusal and saves nothing", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);
    answer("select", videoPackVideos, [{ count: 0 }]);
    vi.mocked(resolveVideo).mockRejectedValue(new Refusal("YouTube has no public video there. Check the link."));

    await expect(addVideoPackVideo(PACK, USER, VIDEO_LINK)).rejects.toThrow("YouTube has no public video there.");
    expect(sent("insert", videoPackVideos)).toHaveLength(0);
  });
});

describe("removeVideoPackVideo", () => {
  it("refuses a pack that is not the caller's and deletes nothing", async () => {
    const refused = removeVideoPackVideo(PACK, USER, VIDEO);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expectOwnerScoped(sent("select", videoPacks)[0], PACK, USER);
    expect(sent("delete", videoPackVideos)).toHaveLength(0);
  });

  it("removes that video from that pack only", async () => {
    answer("select", videoPacks, [{ id: PACK, ownerUserId: USER }]);

    await removeVideoPackVideo(PACK, USER, VIDEO);

    expect(sent("delete", videoPackVideos)).toHaveLength(1);
    const { sql, params } = rendered(sent("delete", videoPackVideos)[0]);
    expect(sql).toMatch(/"pack_id" = \$1 and .*"video_id" = \$2/);
    expect(params).toEqual([PACK, VIDEO]);
    expect(sent("delete", videoPackChannels)).toHaveLength(0);
  });
});

describe("subscribeToVideoPack", () => {
  it("refuses a pack that is not shared, or is the caller's own", async () => {
    const refused = subscribeToVideoPack(PACK, USER);

    await expect(refused).rejects.toThrow(Refusal);
    await expect(refused).rejects.toThrow("Pack not found");
    expect(sent("insert", videoPackSubscriptions)).toHaveLength(0);

    // No row comes back for either reason because the lookup asks for both.
    const { sql, params } = rendered(sent("select", videoPacks)[0]);
    expect(sql).toMatch(/"video_packs"\."id" = \$1/);
    expect(sql).toMatch(/"video_packs"\."is_shared" = \$2/);
    expect(sql).toMatch(/"video_packs"\."owner_user_id" <> \$3/);
    expect(params).toEqual([PACK, true, USER]);
  });

  it("subscribes the caller to a pack somebody else shares, once", async () => {
    answer("select", videoPacks, [{ id: PACK }]);

    await subscribeToVideoPack(PACK, USER);

    const [insert] = sent("insert", videoPackSubscriptions);
    expect(insert.values).toEqual({ packId: PACK, userId: USER });
    expect(insert.conflictTarget).toEqual([videoPackSubscriptions.packId, videoPackSubscriptions.userId]);
  });
});

describe("unsubscribeFromVideoPack", () => {
  it("removes only the caller's own subscription", async () => {
    await unsubscribeFromVideoPack(PACK, USER);

    const { sql, params } = rendered(sent("delete", videoPackSubscriptions)[0]);
    expect(sql).toMatch(/"pack_id" = \$1 and .*"user_id" = \$2/);
    expect(params).toEqual([PACK, USER]);
  });
});

describe("listMyVideoPacks", () => {
  const row = { description: null, isShared: true };
  const own = { ...row, id: PACK_B, name: "Zed", ownerUserId: USER, ownerFullName: "Me", subscription: null };
  const followed = { ...row, id: PACK, name: "Dev", ownerUserId: OTHER, ownerFullName: " Ana ", subscription: PACK };

  it("lists the reader's own packs first, and names the owner of the ones they follow", async () => {
    answer("select", videoPacks, [followed, own]);
    answer("select", videoPackSubscriptions, [{ packId: PACK, count: 3 }]);

    const packs = await listMyVideoPacks(USER);

    expect(packs).toEqual([
      { ...row, id: PACK_B, name: "Zed", role: "owner", ownerName: null, subscribers: 0, channels: [], videos: [] },
      { ...row, id: PACK, name: "Dev", role: "subscriber", ownerName: "Ana", subscribers: 3, channels: [], videos: [] },
    ]);
  });

  it("asks once for the packs: owned, or followed while still shared, joined to this reader's subscription only", async () => {
    await listMyVideoPacks(USER);

    const [read, ...more] = sent("select", videoPacks);
    expect(more).toHaveLength(0);
    const where = rendered(read);
    expect(where.sql).toBe(
      '("video_packs"."owner_user_id" = $1 or ("video_packs"."is_shared" = $2 and "video_pack_subscriptions"."pack_id" is not null))'
    );
    expect(where.params).toEqual([USER, true]);
    const subscription = read.joins?.find((join) => join.table === videoPackSubscriptions);
    const on = new PgDialect().sqlToQuery(subscription!.on);
    expect(on.sql).toMatch(/"video_pack_subscriptions"\."user_id" = \$1/);
    expect(on.params).toEqual([USER]);
  });

  it("never reads the owner's email", async () => {
    await listMyVideoPacks(USER);

    const [read] = sent("select", videoPacks);
    expect(Object.values(read.fields ?? {})).toContain(users.fullName);
    expect(Object.values(read.fields ?? {})).not.toContain(users.email);
  });

  it("gives the dashboard its videos without counting subscribers", async () => {
    answer("select", videoPacks, [own]);

    await getDashboardVideos(USER, "2026-12-28", "UTC");

    expect(sent("select", videoPackChannels)).toHaveLength(1);
    expect(sent("select", videoPackVideos)).toHaveLength(1);
    expect(sent("select", videoPackSubscriptions)).toHaveLength(0);
  });
});

describe("listSharedVideoPacks", () => {
  it("asks only for packs others share that the reader does not follow", async () => {
    await listSharedVideoPacks(USER);

    const { sql, params } = rendered(sent("select", videoPacks)[0]);
    expect(sql).toBe(
      '("video_packs"."is_shared" = $1 and "video_packs"."owner_user_id" <> $2 and "video_pack_subscriptions"."pack_id" is null)'
    );
    expect(params).toEqual([true, USER]);
  });

  it("leaves out a shared pack with no channels, and names an owner without a name 'Another member'", async () => {
    const row = { description: null, isShared: true, ownerUserId: OTHER, ownerFullName: "  " };
    answer("select", videoPacks, [
      { ...row, id: PACK, name: "Dev" },
      { ...row, id: PACK_B, name: "Empty" },
    ]);
    answer("select", videoPackChannels, [
      { packId: PACK, channelId: CHANNEL_A, title: "Fireship", handle: "@fireship", avatarUrl: null },
    ]);

    const packs = await listSharedVideoPacks(USER);

    expect(packs).toHaveLength(1);
    expect(packs[0]).toMatchObject({ id: PACK, role: "none", ownerName: "Another member", subscribers: 0 });
    expect(packs[0].channels).toEqual([FOUND]);
  });

  it("keeps a shared pack that holds only single videos, each dated by when it was added", async () => {
    const row = { description: null, isShared: true, ownerUserId: OTHER };
    answer("select", videoPacks, [
      { ...row, id: PACK, name: "Watch later" },
      { ...row, id: PACK_B, name: "Empty" },
    ]);
    const stored = { packId: PACK, updatedAt: new Date("2026-12-18T00:00:00.000Z") };
    answer("select", videoPackVideos, [
      { ...stored, ...FOUND_VIDEO, id: "row-1", createdAt: new Date("2026-12-17T09:30:00.000Z") },
      { ...stored, id: "row-2", videoId: VIDEO_B, title: "A Short", channelTitle: "Theo", isShort: true, createdAt: new Date("2026-12-02T08:00:00.000Z") },
    ]);

    const packs = await listSharedVideoPacks(USER);

    expect(packs.map((item) => item.id)).toEqual([PACK]);
    expect(packs[0].channels).toEqual([]);
    expect(packs[0].videos).toEqual([
      { ...FOUND_VIDEO, addedAt: "2026-12-17T09:30:00.000Z" },
      { videoId: VIDEO_B, title: "A Short", channelTitle: "Theo", isShort: true, addedAt: "2026-12-02T08:00:00.000Z" },
    ]);
  });

  it("reads the single videos of the listed packs only, newest addition first", async () => {
    const row = { description: null, isShared: true, ownerUserId: OTHER };
    answer("select", videoPacks, [
      { ...row, id: PACK, name: "Dev" },
      { ...row, id: PACK_B, name: "Music" },
    ]);

    await listSharedVideoPacks(USER);

    const [read] = sent("select", videoPackVideos);
    const where = rendered(read);
    expect(where.sql).toMatch(/"video_pack_videos"\."pack_id" in \(\$1, \$2\)/);
    expect(where.params).toEqual([PACK, PACK_B]);
    if (!read.order) throw new Error("the statement has no ORDER BY");
    expect(new PgDialect().sqlToQuery(read.order).sql).toBe('"video_pack_videos"."created_at" desc');
  });

  it("gives a pack with no single videos an empty list", async () => {
    answer("select", videoPacks, [{ description: null, isShared: true, ownerUserId: OTHER, id: PACK, name: "Dev" }]);
    answer("select", videoPackChannels, [
      { packId: PACK, channelId: CHANNEL_A, title: "Fireship", handle: "@fireship", avatarUrl: null },
    ]);

    const [only] = await listSharedVideoPacks(USER);

    expect(only.videos).toEqual([]);
  });
});

describe("videosOfPacks", () => {
  function pack(id: string, channels: [string, string][], videos: PackVideo[] = []): VideoPack {
    return {
      id,
      name: id,
      description: null,
      isShared: false,
      role: "owner",
      ownerName: null,
      subscribers: 0,
      channels: channels.map(([channelId, title]) => ({ channelId, title, handle: null, avatarUrl: null })),
      videos,
    };
  }

  function saved(videoId: string, addedAt: string, over: Partial<PackVideo> = {}): PackVideo {
    return { videoId, title: `Saved ${videoId}`, channelTitle: "Somebody", isShort: false, addedAt, ...over };
  }

  function video(id: string, publishedAt: string): FeedVideo {
    return { id, title: `Video ${id}`, publishedAt, thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, isShort: false };
  }

  it("merges the feeds newest first and tags each video with every pack its channel is in", async () => {
    vi.mocked(getChannelFeed).mockImplementation(async (channelId) => {
      if (channelId === CHANNEL_A) {
        return {
          channelId: CHANNEL_A,
          title: "Fireship",
          videos: [video("a-new", "2026-12-17T10:00:00.000Z"), video("a-old", "2026-12-01T10:00:00.000Z")],
        };
      }
      if (channelId === CHANNEL_B) {
        return { channelId: CHANNEL_B, title: "Theo", videos: [video("b-mid", "2026-12-10T10:00:00.000Z")] };
      }
      return null;
    });

    const result = await videosOfPacks([
      pack(PACK, [
        [CHANNEL_A, "Fireship"],
        [CHANNEL_B, "Theo"],
      ]),
      pack(PACK_B, [
        [CHANNEL_A, "Fireship"],
        [CHANNEL_C, "Gone Dark"],
      ]),
    ]);

    expect(result.videos.map((item) => item.id)).toEqual(["a-new", "b-mid", "a-old"]);
    expect(result.videos[0]).toEqual({
      ...video("a-new", "2026-12-17T10:00:00.000Z"),
      channelId: CHANNEL_A,
      channelTitle: "Fireship",
      saved: false,
      packIds: [PACK, PACK_B],
    });
    expect(result.videos.every((item) => !item.saved)).toBe(true);
    expect(result.videos[1].packIds).toEqual([PACK]);
    expect(result.videos[2].packIds).toEqual([PACK, PACK_B]);

    // A channel two packs share is asked for once.
    expect(getChannelFeed).toHaveBeenCalledTimes(3);
    expect(vi.mocked(getChannelFeed).mock.calls.filter(([id]) => id === CHANNEL_A)).toHaveLength(1);

    expect(result.unavailable).toEqual(["Gone Dark"]);
  });

  it("asks YouTube nothing when no pack has a channel", async () => {
    await expect(videosOfPacks([pack(PACK, [])])).resolves.toEqual({ videos: [], unavailable: [] });
    expect(getChannelFeed).not.toHaveBeenCalled();
  });

  it("hands every video over: a quiet pack is not cut out by a busy one", async () => {
    const day = Date.parse("2026-01-01T00:00:00.000Z");
    const videos = Array.from({ length: 130 }, (_, n) => video(`v${n}`, new Date(day + n * 3_600_000).toISOString()));
    vi.mocked(getChannelFeed).mockResolvedValue({ channelId: CHANNEL_A, title: "Fireship", videos });

    const result = await videosOfPacks([pack(PACK, [[CHANNEL_A, "Fireship"]])]);

    expect(result.videos).toHaveLength(130);
    expect(result.videos[0].id).toBe("v129");
    expect(result.videos[129].id).toBe("v0");
  });

  describe("with videos added by hand", () => {
    const FIRESHIP = {
      channelId: CHANNEL_A,
      title: "Fireship",
      videos: [video("a-new", "2026-12-17T10:00:00.000Z"), video(VIDEO, "2024-03-01T10:00:00.000Z")],
    };

    it("shows a pack's saved video without asking YouTube: no channel id, dated the day it was added", async () => {
      const result = await videosOfPacks([
        pack(PACK, [], [saved(VIDEO, "2026-12-16T08:00:00.000Z", { title: "Never gonna", channelTitle: "Rick", isShort: true })]),
      ]);

      expect(result).toEqual({
        videos: [
          {
            id: VIDEO,
            title: "Never gonna",
            channelId: null,
            channelTitle: "Rick",
            publishedAt: "2026-12-16T08:00:00.000Z",
            thumbnailUrl: `https://i.ytimg.com/vi/${VIDEO}/mqdefault.jpg`,
            isShort: true,
            saved: true,
            packIds: [PACK],
          },
        ],
        unavailable: [],
      });
      expect(getChannelFeed).not.toHaveBeenCalled();
    });

    it("places a saved video among the feeds by the day it was added", async () => {
      vi.mocked(getChannelFeed).mockResolvedValue({
        channelId: CHANNEL_A,
        title: "Fireship",
        videos: [video("a-new", "2026-12-17T10:00:00.000Z"), video("a-old", "2026-12-01T10:00:00.000Z")],
      });

      const result = await videosOfPacks([
        pack(PACK, [[CHANNEL_A, "Fireship"]], [saved(VIDEO, "2026-12-10T08:00:00.000Z"), saved(VIDEO_B, "2026-12-18T08:00:00.000Z")]),
      ]);

      expect(result.videos.map((item) => [item.id, item.saved])).toEqual([
        [VIDEO_B, true],
        ["a-new", false],
        [VIDEO, true],
        ["a-old", false],
      ]);
    });

    it("lists a video once when a feed has it too: the saved one wins, and keeps the feed's channel and packs", async () => {
      vi.mocked(getChannelFeed).mockResolvedValue(FIRESHIP);

      const result = await videosOfPacks([
        pack(PACK, [[CHANNEL_A, "Fireship"]]),
        pack(PACK_B, [], [saved(VIDEO, "2026-12-18T08:00:00.000Z", { title: "As saved", channelTitle: "Fireship (saved)" })]),
      ]);

      expect(result.videos.map((item) => item.id)).toEqual([VIDEO, "a-new"]);
      expect(result.videos[0]).toEqual({
        id: VIDEO,
        title: "As saved",
        channelId: CHANNEL_A,
        channelTitle: "Fireship (saved)",
        publishedAt: "2026-12-18T08:00:00.000Z",
        thumbnailUrl: `https://i.ytimg.com/vi/${VIDEO}/mqdefault.jpg`,
        isShort: false,
        saved: true,
        packIds: [PACK, PACK_B],
      });
      // Its neighbour from the same feed is untouched.
      expect(result.videos[1]).toMatchObject({ id: "a-new", saved: false, channelId: CHANNEL_A, packIds: [PACK] });
    });

    it("names a pack once when the video is saved in it and its channel is in it too", async () => {
      vi.mocked(getChannelFeed).mockResolvedValue(FIRESHIP);

      const result = await videosOfPacks([pack(PACK, [[CHANNEL_A, "Fireship"]], [saved(VIDEO, "2026-12-18T08:00:00.000Z")])]);

      expect(result.videos.filter((item) => item.id === VIDEO)).toHaveLength(1);
      expect(result.videos[0]).toMatchObject({ id: VIDEO, saved: true, packIds: [PACK] });
    });

    it.each([
      ["the later pack comes first", "2026-12-18T08:00:00.000Z", "2026-12-05T08:00:00.000Z"],
      ["the later pack comes last", "2026-12-05T08:00:00.000Z", "2026-12-18T08:00:00.000Z"],
    ])("keeps the later date of a video saved in two packs, when %s", async (_what, first, second) => {
      const result = await videosOfPacks([pack(PACK, [], [saved(VIDEO, first)]), pack(PACK_B, [], [saved(VIDEO, second)])]);

      expect(result.videos).toHaveLength(1);
      expect(result.videos[0]).toMatchObject({
        id: VIDEO,
        saved: true,
        channelId: null,
        publishedAt: "2026-12-18T08:00:00.000Z",
        packIds: [PACK, PACK_B],
      });
    });

    it("dates a video saved in two packs by the saves, never by its older upload in a feed", async () => {
      vi.mocked(getChannelFeed).mockResolvedValue({
        ...FIRESHIP,
        videos: [video(VIDEO, "2026-12-17T23:00:00.000Z")],
      });

      const result = await videosOfPacks([
        pack(PACK, [[CHANNEL_A, "Fireship"]], [saved(VIDEO, "2026-12-03T08:00:00.000Z")]),
        pack(PACK_B, [], [saved(VIDEO, "2026-12-09T08:00:00.000Z")]),
      ]);

      expect(result.videos).toHaveLength(1);
      expect(result.videos[0]).toMatchObject({
        channelId: CHANNEL_A,
        publishedAt: "2026-12-09T08:00:00.000Z",
        packIds: [PACK, PACK_B],
      });
    });

    it("still shows saved videos when a pack's channel cannot be read", async () => {
      vi.mocked(getChannelFeed).mockResolvedValue(null);

      const result = await videosOfPacks([pack(PACK, [[CHANNEL_C, "Gone Dark"]], [saved(VIDEO, "2026-12-16T08:00:00.000Z")])]);

      expect(result.unavailable).toEqual(["Gone Dark"]);
      expect(result.videos).toHaveLength(1);
      expect(result.videos[0]).toMatchObject({ id: VIDEO, saved: true, channelId: null });
    });
  });
});
