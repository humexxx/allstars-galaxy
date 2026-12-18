import { calendarDayInTimeZone, formatShortDay, formatTime, formatWeekdayDay } from "@/lib/utils/date";
import type { Video } from "@/types/videos";

export type VideoDay = {
  key: string;
  label: string;
  videos: Video[];
  /** A section that spans days says each video's day, not its hour. */
  spansDays: boolean;
};

/** Days that get a section of their own; older videos share one. */
const DAYS_APART = 7;
const EARLIER = "earlier";

function daysBefore(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
}

/**
 * Videos under the day they went up, on the reader's calendar: "Today" is
 * what a daily channel is opened for. The last week gets a section a day;
 * what is older shares "Earlier", or a channel that uploads monthly would
 * trail a year of one-video days. Input and output newest first.
 */
export function groupVideosByDay(videos: Video[], today: string, timeZone: string): VideoDay[] {
  const yesterday = daysBefore(today, 1);
  const oldest = daysBefore(today, DAYS_APART - 1);
  const days: VideoDay[] = [];
  for (const video of videos) {
    const day = calendarDayInTimeZone(new Date(video.publishedAt), timeZone).toISOString().slice(0, 10);
    const key = day < oldest ? EARLIER : day;
    const last = days.at(-1);
    if (last?.key === key) {
      last.videos.push(video);
      continue;
    }
    days.push({
      key,
      label:
        key === EARLIER ? "Earlier" : key === today ? "Today" : key === yesterday ? "Yesterday" : formatWeekdayDay(key),
      videos: [video],
      spansDays: key === EARLIER,
    });
  }
  return days;
}

/** When a card says it went up: the hour inside a day's section, the day inside "Earlier". */
export function videoWhen(video: Video, day: VideoDay, timeZone: string): string {
  return day.spansDays ? formatShortDay(video.publishedAt, timeZone) : formatTime(video.publishedAt, timeZone);
}
