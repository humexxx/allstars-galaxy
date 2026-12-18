import { describe, expect, it } from "vitest";

import type { Video } from "@/types/videos";

import { groupVideosByDay, videoTime } from "./days";

function video(id: string, publishedAt: string): Video {
  return { id, title: id, channelId: "UC", channelTitle: "Channel", publishedAt, thumbnailUrl: "", packIds: [] };
}

describe("groupVideosByDay", () => {
  const videos = [
    video("a", "2026-12-18T17:00:00.000Z"),
    video("b", "2026-12-18T03:00:00.000Z"),
    video("c", "2026-12-17T03:00:00.000Z"),
    video("d", "2026-12-10T12:00:00.000Z"),
  ];

  it("groups by the reader's calendar day, not UTC's", () => {
    // 03:00 UTC is still the evening before in Costa Rica.
    const days = groupVideosByDay(videos, "2026-12-18", "America/Costa_Rica");
    expect(days.map((day) => [day.label, day.videos.map((v) => v.id)])).toEqual([
      ["Today", ["a"]],
      ["Yesterday", ["b"]],
      [expect.stringContaining("Dec 16"), ["c"]],
      [expect.stringContaining("Dec 10"), ["d"]],
    ]);
  });

  it("keeps UTC days for a reader in UTC", () => {
    const days = groupVideosByDay(videos, "2026-12-18", "UTC");
    expect(days.map((day) => day.videos.length)).toEqual([2, 1, 1]);
    expect(days[0].key).toBe("2026-12-18");
  });

  it("is empty for no videos", () => {
    expect(groupVideosByDay([], "2026-12-18", "UTC")).toEqual([]);
  });
});

describe("videoTime", () => {
  it("is the reader's clock", () => {
    expect(videoTime("2026-12-18T17:06:00.000Z", "America/Costa_Rica")).toBe("11:06 AM");
  });
});
