import { calendarDayInTimeZone, formatWeekdayDay } from "@/lib/utils/date";
import type { Video } from "@/types/videos";

export type VideoDay = { key: string; label: string; videos: Video[] };

function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Videos under the day they went up, on the reader's calendar: "Today" is
 * what a daily channel is opened for. Input and output newest first.
 */
export function groupVideosByDay(videos: Video[], today: string, timeZone: string): VideoDay[] {
  const yesterday = dayBefore(today);
  const days: VideoDay[] = [];
  for (const video of videos) {
    const key = calendarDayInTimeZone(new Date(video.publishedAt), timeZone).toISOString().slice(0, 10);
    const last = days.at(-1);
    if (last?.key === key) {
      last.videos.push(video);
      continue;
    }
    days.push({
      key,
      label: key === today ? "Today" : key === yesterday ? "Yesterday" : formatWeekdayDay(key),
      videos: [video],
    });
  }
  return days;
}

/** "2:05 PM", in the reader's zone. */
export function videoTime(publishedAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(publishedAt));
}
