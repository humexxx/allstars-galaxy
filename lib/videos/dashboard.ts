import type { DashboardVideos, Video } from "@/types/videos";

import { videoDay } from "./days";

/** Tiles on the dashboard card: one row on a wide screen. */
export const DASHBOARD_VIDEOS = 4;

/**
 * What the dashboard says about the reader's channels: how many full videos
 * went up today, and the newest few. Shorts stay on the Videos page, where
 * the reader chose to look at them.
 */
export function dashboardVideos(videos: Video[], today: string, timeZone: string): DashboardVideos {
  const full = videos.filter((video) => !video.isShort);
  return {
    videos: full.slice(0, DASHBOARD_VIDEOS),
    newToday: full.filter((video) => videoDay(video.publishedAt, timeZone) === today).length,
  };
}
