import { describe, expect, it } from "vitest";

import type { Video } from "@/types/videos";

import { dashboardVideos } from "./dashboard";

function video(id: string, publishedAt: string, isShort = false): Video {
  return { id, title: id, channelId: "UC", channelTitle: "Channel", publishedAt, thumbnailUrl: "", isShort, saved: false, packIds: [] };
}

describe("dashboardVideos", () => {
  const videos = [
    video("short", "2026-12-18T18:00:00.000Z", true),
    video("a", "2026-12-18T17:00:00.000Z"),
    video("b", "2026-12-18T03:00:00.000Z"),
    video("c", "2026-12-17T10:00:00.000Z"),
    video("d", "2026-12-16T10:00:00.000Z"),
    video("e", "2026-12-15T10:00:00.000Z"),
  ];

  it("keeps the newest four full videos and leaves Shorts out", () => {
    expect(dashboardVideos(videos, "2026-12-18", "UTC").videos.map((v) => v.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("counts today on the reader's calendar", () => {
    expect(dashboardVideos(videos, "2026-12-18", "UTC").newToday).toBe(2);
    // 03:00 UTC was still the 17th in Costa Rica.
    expect(dashboardVideos(videos, "2026-12-18", "America/Costa_Rica").newToday).toBe(1);
  });

  it("is empty with nothing to show", () => {
    expect(dashboardVideos([], "2026-12-18", "UTC")).toEqual({ videos: [], newToday: 0 });
  });
});
