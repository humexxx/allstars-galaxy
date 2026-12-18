import { calendarDayInTimeZone, formatShortDay, formatTime, formatWeekdayDay } from "@/lib/utils/date";

export type VideoWhen = {
  /** "Today · 6:45 AM", "Yesterday · 7:43 AM", "Mon, Dec 14", "Dec 7". */
  label: string;
  isToday: boolean;
};

function daysBefore(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
}

/** The calendar day an upload falls on for the reader, as `YYYY-MM-DD`. */
export function videoDay(publishedAt: string, timeZone: string): string {
  return calendarDayInTimeZone(new Date(publishedAt), timeZone).toISOString().slice(0, 10);
}

/**
 * When a video went up, said on its own card. The feed is one grid: a section
 * a day left a row of one card for every day of a channel that uploads daily.
 * The hour matters today and yesterday; after that the day is enough.
 */
export function videoWhen(publishedAt: string, today: string, timeZone: string): VideoWhen {
  const day = videoDay(publishedAt, timeZone);
  if (day === today) return { label: `Today · ${formatTime(publishedAt, timeZone)}`, isToday: true };
  if (day === daysBefore(today, 1)) {
    return { label: `Yesterday · ${formatTime(publishedAt, timeZone)}`, isToday: false };
  }
  return { label: day >= daysBefore(today, 6) ? formatWeekdayDay(day) : formatShortDay(day), isToday: false };
}
