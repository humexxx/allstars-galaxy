import { describe, expect, it } from "vitest";

import { addVideoChannelSchema, removeVideoChannelSchema, videoPackSchema } from "./videos";

const PACK = "3f0b1c1e-8a53-4a0b-9d0e-7f3b6c1a2d4e";

describe("videoPackSchema", () => {
  it("trims, and a pack is private until said otherwise", () => {
    expect(videoPackSchema.parse({ name: "  Finance ", description: "  " })).toEqual({
      name: "Finance",
      description: null,
      isShared: false,
    });
  });

  it("refuses an empty or overlong name with words for the reader", () => {
    expect(videoPackSchema.safeParse({ name: "   " }).error?.issues[0].message).toBe("Give the pack a name");
    expect(videoPackSchema.safeParse({ name: "x".repeat(61) }).success).toBe(false);
  });
});

describe("channel schemas", () => {
  it("takes what was pasted, trimmed", () => {
    expect(addVideoChannelSchema.parse({ packId: PACK, channel: " @Fireship " }).channel).toBe("@Fireship");
  });

  it("refuses a pack id that is not one", () => {
    expect(addVideoChannelSchema.safeParse({ packId: "1", channel: "@Fireship" }).success).toBe(false);
  });

  it("removes only by a real channel id", () => {
    expect(removeVideoChannelSchema.safeParse({ packId: PACK, channelId: "UCsBjURrPoezykLs9EqgamOA" }).success).toBe(true);
    expect(removeVideoChannelSchema.safeParse({ packId: PACK, channelId: "%' OR 1=1" }).success).toBe(false);
  });
});
