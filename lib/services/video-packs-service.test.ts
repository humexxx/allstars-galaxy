import type { FeedVideo } from "@/lib/videos/youtube-parse";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Op = "select" | "insert" | "update" | "delete";
type Call = { op: Op; table: unknown; where?: SQL; values?: unknown; set?: unknown; conflictTarget?: unknown };

// Every statement the service sends is recorded, and answered from the rows
// queued for its verb and table (nothing queued = no rows).
const { calls, answers, start } = vi.hoisted(() => {
  const calls: Call[] = [];
  const answers = new Map<string, Map<unknown, unknown[][]>>();
  function start(op: Op, table?: unknown): Record<string, unknown> {
    const call: Call = { op, table };
    calls.push(call);
    const chain: Record<string, unknown> = {};
    for (const step of ["orderBy", "groupBy", "limit", "returning"]) chain[step] = () => chain;
    chain.from = (from: unknown) => {
      call.table = from;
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
    select: () => start("select"),
    insert: (table: unknown) => start("insert", table),
    update: (table: unknown) => start("update", table),
    delete: (table: unknown) => start("delete", table),
  },
}));

vi.mock("./youtube-service", () => ({
  getChannelFeed: vi.fn(),
  resolveChannel: vi.fn(),
}));

import { users, videoPackChannels, videoPacks, videoPackSubscriptions } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import type { VideoChannel, VideoPack } from "@/types/videos";

import {
  addVideoPackChannel,
  createVideoPack,
  deleteVideoPack,
  listSharedVideoPacks,
  MAX_CHANNELS_PER_PACK,
  MAX_PACKS,
  removeVideoPackChannel,
  subscribeToVideoPack,
  unsubscribeFromVideoPack,
  updateVideoPack,
  videosOfPacks,
} from "./video-packs-service";
import { getChannelFeed, resolveChannel } from "./youtube-service";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const PACK = "11111111-1111-4111-8111-111111111111";
const PACK_B = "22222222-2222-4222-8222-222222222222";
const CHANNEL_A = "UCaaaaaaaaaaaaaaaaaaaaaa";
const CHANNEL_B = "UCbbbbbbbbbbbbbbbbbbbbbb";
const CHANNEL_C = "UCcccccccccccccccccccccc";

const DATA = { name: "Dev", description: null, isShared: false };
const FOUND: VideoChannel = { channelId: CHANNEL_A, title: "Fireship", handle: "@fireship", avatarUrl: null };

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

describe("listSharedVideoPacks", () => {
  it("leaves out a shared pack with no channels, and names an owner without a name 'Another member'", async () => {
    const row = { description: null, isShared: true, ownerUserId: OTHER };
    answer("select", videoPacks, [
      { ...row, id: PACK, name: "Dev" },
      { ...row, id: PACK_B, name: "Empty" },
    ]);
    answer("select", videoPackChannels, [
      { packId: PACK, channelId: CHANNEL_A, title: "Fireship", handle: "@fireship", avatarUrl: null },
    ]);
    answer("select", users, [{ id: OTHER, fullName: "  " }]);

    const packs = await listSharedVideoPacks(USER);

    expect(packs).toHaveLength(1);
    expect(packs[0]).toMatchObject({ id: PACK, role: "none", ownerName: "Another member", subscribers: 0 });
    expect(packs[0].channels).toEqual([FOUND]);
  });
});

describe("videosOfPacks", () => {
  function pack(id: string, channels: [string, string][]): VideoPack {
    return {
      id,
      name: id,
      description: null,
      isShared: false,
      role: "owner",
      ownerName: null,
      subscribers: 0,
      channels: channels.map(([channelId, title]) => ({ channelId, title, handle: null, avatarUrl: null })),
    };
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
      packIds: [PACK, PACK_B],
    });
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
});
