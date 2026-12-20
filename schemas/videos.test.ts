import { describe, expect, it } from "vitest";

import {
  addPackVideoSchema,
  addVideoChannelSchema,
  removePackVideoSchema,
  removeVideoChannelSchema,
  videoPackSchema,
} from "./videos";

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

describe("single video schemas", () => {
  const LINK = "https://youtu.be/dQw4w9WgXcQ";

  it("takes the link that was pasted, trimmed", () => {
    expect(addPackVideoSchema.parse({ packId: PACK, video: `  ${LINK} ` })).toEqual({ packId: PACK, video: LINK });
  });

  it("refuses a pack id that is not one", () => {
    expect(addPackVideoSchema.safeParse({ packId: "1", video: LINK }).success).toBe(false);
    expect(removePackVideoSchema.safeParse({ packId: "1", videoId: "dQw4w9WgXcQ" }).success).toBe(false);
  });

  it("refuses what is too short to be a link, counting it after the trim", () => {
    expect(addPackVideoSchema.safeParse({ packId: PACK, video: "   " }).error?.issues[0].message).toBe(
      "Paste the video's link"
    );
    expect(addPackVideoSchema.safeParse({ packId: PACK, video: "  1234567      " }).success).toBe(false);
    expect(addPackVideoSchema.safeParse({ packId: PACK, video: "12345678" }).success).toBe(true);
  });

  it("refuses a link past 300 characters with words for the reader", () => {
    const base = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&x=";
    expect(addPackVideoSchema.safeParse({ packId: PACK, video: base.padEnd(300, "x") }).success).toBe(true);
    expect(addPackVideoSchema.safeParse({ packId: PACK, video: base.padEnd(301, "x") }).error?.issues[0].message).toBe(
      "That is too long for a video link"
    );
  });

  it("removes only by a real video id", () => {
    expect(removePackVideoSchema.safeParse({ packId: PACK, videoId: "a-b_c1234XY" }).success).toBe(true);
    for (const videoId of ["dQw4w9WgXc", "dQw4w9WgXcQQ", "%' OR 1=1 --", "dQw4w9WgXc/"]) {
      const refused = removePackVideoSchema.safeParse({ packId: PACK, videoId });
      expect(refused.error?.issues[0].message).toBe("Video not found");
    }
  });
});
