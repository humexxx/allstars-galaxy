import { describe, expect, it } from "vitest";

import type { Video } from "@/types/videos";

import { groupVideosByDay, videoWhen } from "./days";

function video(id: string, publishedAt: string): Video {
  return { id, title: id, channelId: "UC", channelTitle: "Channel", publishedAt, thumbnailUrl: "", isShort: false, packIds: [] };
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
      ["Earlier", ["d"]],
    ]);
  });

  it("keeps UTC days for a reader in UTC", () => {
    const days = groupVideosByDay(videos, "2026-12-18", "UTC");
    expect(days.map((day) => day.videos.length)).toEqual([2, 1, 1]);
    expect(days[0].key).toBe("2026-12-18");
  });

  it("gives the last week a section a day and puts what is older under Earlier", () => {
    const old = [
      video("week", "2026-12-12T12:00:00.000Z"),
      video("older", "2026-12-11T12:00:00.000Z"),
      video("oldest", "2026-06-01T12:00:00.000Z"),
    ];
    const days = groupVideosByDay(old, "2026-12-18", "UTC");
    expect(days.map((day) => [day.label, day.spansDays, day.videos.map((v) => v.id)])).toEqual([
      [expect.stringContaining("Dec 12"), false, ["week"]],
      ["Earlier", true, ["older", "oldest"]],
    ]);
  });

  it("is empty for no videos", () => {
    expect(groupVideosByDay([], "2026-12-18", "UTC")).toEqual([]);
  });
});

describe("videoWhen", () => {
  it("is the hour inside a day and the day inside Earlier", () => {
    const [today, earlier] = groupVideosByDay(
      [video("a", "2026-12-18T17:06:00.000Z"), video("b", "2026-06-01T17:06:00.000Z")],
      "2026-12-18",
      "UTC"
    );
    expect(videoWhen(today.videos[0], today, "UTC")).toBe("5:06 PM");
    expect(videoWhen(today.videos[0], today, "America/Costa_Rica")).toBe("11:06 AM");
    expect(videoWhen(earlier.videos[0], earlier, "UTC")).toContain("Jun 1");
  });
});
