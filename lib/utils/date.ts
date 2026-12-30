/**
 * Date formatting for the UI. One place so the same intent reads the same on
 * every screen ("Sep 3, 2026" everywhere a single day is shown).
 *
 * Always `en-US` — the app's copy is English, and letting the browser pick the
 * locale made day/month order change per visitor and differ between the server
 * render and the client.
 *
 * A date-only value (`YYYY-MM-DD`, what Postgres `date` columns return) is a
 * CALENDAR DAY, not an instant: `new Date("2026-03-08")` is UTC midnight, which
 * renders as Mar 7 anywhere west of Greenwich. `toDay` reads it as local.
 * Timestamps (Date objects, ISO strings with a time) keep their instant.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** A `YYYY-MM-DD` calendar day rather than an instant. */
export function isCalendarDay(value: string): boolean {
  return DATE_ONLY.test(value);
}

export type DateInput = Date | string;

/** A date-only string as local midnight; anything else as the instant it is. */
export function toDay(value: DateInput): Date {
  if (value instanceof Date) return value;
  if (isCalendarDay(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** The LOCAL calendar day `date` falls on, as `YYYY-MM-DD`. */
export function localDayOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * A `YYYY-MM-DD` calendar day as a local `Date`, or null when `day` is not one.
 * `noon` keeps a value that is later read through a zone shift on the same day.
 */
export function dateFromDay(
  day: string | null | undefined,
  { at = "midnight" }: { at?: "midnight" | "noon" } = {}
): Date | null {
  if (!day || !isCalendarDay(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, at === "noon" ? 12 : 0);
}

/** A UTC-midnight day (the finance schedule's encoding) as local midnight of the same calendar day. */
export function utcDayToLocal(date: Date): Date {
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** A local calendar day as UTC midnight of the same calendar day. */
export function localDayToUtc(date: Date): Date {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const WEEKDAY_DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const LONG_WEEKDAY_DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" });
const WEEKDAY_DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const MONTH_LONG = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const MONTH_SHORT = new Intl.DateTimeFormat("en-US", { month: "short" });
const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const LONG_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const zoned = new Map<string, Intl.DateTimeFormat>();

/**
 * Formats `value` with `base`'s options, in `timeZone` when one is given.
 *
 * An instant rendered by a client component is formatted twice — in UTC on
 * the server, in the browser's zone on hydration — so every evening west of
 * Greenwich the two disagreed on the day and React threw the markup away.
 * Passing the reader's zone (`useReaderTimeZone()`) makes both renders agree.
 * A date-only string stays the calendar day it names, whatever the zone.
 */
function formatIn(base: Intl.DateTimeFormat, value: DateInput, timeZone?: string): string {
  if (!timeZone) return base.format(toDay(value));
  if (typeof value === "string" && isCalendarDay(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return zonedFormatter(base, "UTC").format(new Date(Date.UTC(y, m - 1, d)));
  }
  return zonedFormatter(base, timeZone).format(toDay(value));
}

function zonedFormatter(base: Intl.DateTimeFormat, timeZone: string): Intl.DateTimeFormat {
  const options = base.resolvedOptions();
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let formatter = zoned.get(key);
  if (!formatter) {
    // Only the fields these formatters use; `resolvedOptions()` also carries
    // the locale, calendar and the zone being replaced.
    const { weekday, year, month, day, hour, minute, hour12 } = options;
    formatter = new Intl.DateTimeFormat("en-US", {
      weekday,
      year,
      month,
      day,
      hour,
      minute,
      hour12,
      timeZone,
    } as Intl.DateTimeFormatOptions);
    zoned.set(key, formatter);
  }
  return formatter;
}

/** "Sep 3, 2026" */
export function formatDay(value: DateInput, timeZone?: string): string {
  return formatIn(DAY, value, timeZone);
}

/** "Sep 3" */
export function formatShortDay(value: DateInput, timeZone?: string): string {
  return formatIn(SHORT_DAY, value, timeZone);
}

/** "Thu, Sep 3" */
export function formatWeekdayDay(value: DateInput): string {
  return WEEKDAY_DAY.format(toDay(value));
}

/** "Thursday, Sep 3" */
export function formatLongWeekdayDay(value: DateInput): string {
  return LONG_WEEKDAY_DAY.format(toDay(value));
}

/** "Thu, Sep 3, 2026" */
export function formatWeekdayDayYear(value: DateInput): string {
  return WEEKDAY_DAY_YEAR.format(toDay(value));
}

/** "Thursday, September 3, 2026" — article datelines. */
export function formatLongDay(value: DateInput): string {
  return LONG_DAY.format(toDay(value));
}

/** "Sep 2026" */
export function formatMonth(value: DateInput): string {
  return MONTH.format(toDay(value));
}

/**
 * The plans' dates are UTC-midnight days and months, so they are printed in
 * UTC whoever reads them. One instance of each shape: the finance screens
 * each used to build their own.
 */
/** "Sep 2026" */
export const UTC_MONTH_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
/** "September 2026" */
export const UTC_MONTH_YEAR_LONG = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** "Sep 3" */
export const UTC_SHORT_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** "Sep 3, 2026" */
export const UTC_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const UTC_MONTH = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/**
 * "Nov ’26": a projection month (a UTC-midnight date), with the year marked.
 * Written "Nov 26" it read as the 26th of November.
 */
export function formatProjectionMonth(date: Date): string {
  return `${UTC_MONTH.format(date)} ’${String(date.getUTCFullYear()).slice(-2)}`;
}

/** "September 2026". An instant, so a client component passes the reader's zone. */
export function formatMonthLong(value: DateInput, timeZone?: string): string {
  return formatIn(MONTH_LONG, value, timeZone);
}

/** "Thu" */
export function formatWeekday(value: DateInput): string {
  return WEEKDAY.format(toDay(value));
}

/** "Sep" */
export function formatMonthShort(value: DateInput): string {
  return MONTH_SHORT.format(toDay(value));
}

/** "Sep 3, 2026, 4:05 PM" */
/** "2:05 PM". An instant, so a client component passes the reader's zone. */
export function formatTime(value: DateInput, timeZone?: string): string {
  return formatIn(TIME, value, timeZone);
}

export function formatDateTime(value: DateInput, timeZone?: string): string {
  return formatIn(DATE_TIME, value, timeZone);
}

/**
 * "Sep 3 – 10, 2026", "Sep 28 – Oct 2, 2026", "Dec 30, 2026 – Jan 2, 2027".
 * A missing end is a single day.
 */
export function formatDayRange(start: DateInput, end?: DateInput | null): string {
  const s = toDay(start);
  if (!end) return formatDay(s);
  const e = toDay(end);
  if (s.getFullYear() !== e.getFullYear()) return `${formatDay(s)} – ${formatDay(e)}`;
  if (s.getMonth() === e.getMonth()) {
    if (s.getDate() === e.getDate()) return formatDay(s);
    return `${SHORT_DAY.format(s)} – ${e.getDate()}, ${e.getFullYear()}`;
  }
  return `${SHORT_DAY.format(s)} – ${SHORT_DAY.format(e)}, ${e.getFullYear()}`;
}

// ---------- "today" in the user's time zone ----------
//
// The server renders in UTC, so `new Date()` there is the wrong calendar day
// for anyone whose midnight isn't Greenwich's: a reader in Madrid at 00:30 on
// Oct 1 was still shown September. The browser reports its IANA zone in a
// cookie (`TIME_ZONE_COOKIE`, written by `useTimeZoneCookie`) and the server
// resolves "today" in that zone. The result is a CALENDAR DAY encoded as UTC
// midnight — the same shape the finance period helpers expect.

/** Cookie the portal shell writes with the browser's IANA time zone. */
export const TIME_ZONE_COOKIE = "tz";

/** True for a zone `Intl` accepts, e.g. "Europe/Madrid". */
export function isValidTimeZone(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar day `instant` falls on in `timeZone`, as UTC midnight of that
 * day. An unknown or missing zone falls back to UTC.
 */
export function calendarDayInTimeZone(
  instant: Date,
  timeZone?: string | null
): Date {
  const zone = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

/** Today in `timeZone`, as UTC midnight of that calendar day. */
export function todayInTimeZone(
  timeZone?: string | null,
  now: Date = new Date()
): Date {
  return calendarDayInTimeZone(now, timeZone);
}

/**
 * The last millisecond of calendar day `day` (`YYYY-MM-DD`) in `timeZone`, as
 * the instant it is. An unknown or missing zone falls back to UTC.
 *
 * "Until the 16th" means the 16th on the reader's clock. Ending it at UTC
 * midnight instead cuts the last evening off for anyone west of Greenwich.
 */
export function endOfDayInTimeZone(day: string, timeZone?: string | null): Date {
  const zone = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const [y, m, d] = day.split("-").map(Number);
  // A millisecond before the next day starts. That midnight, read as if it
  // were UTC, is one instant per offset in force around it (a day either side
  // brackets any DST change near it), and the next day starts at the earliest
  // of them that is already on its date. Working from 23:59:59.999 instead
  // lands in the first pass of an hour that a fall-back at 24:00 repeats
  // (Chile), and ends the day an hour early.
  const midnight = Date.UTC(y, m - 1, d + 1);
  const nextDay = new Date(midnight).toISOString().slice(0, 10);
  const starts = [-DAY_MS, DAY_MS]
    .map((shift) => midnight - zoneOffsetMs(midnight + shift, zone))
    .filter(
      (t) => calendarDayInTimeZone(new Date(t), zone).toISOString().slice(0, 10) === nextDay
    );
  const start =
    starts.length > 0 ? Math.min(...starts) : midnight - zoneOffsetMs(midnight, zone);
  return new Date(start - 1);
}

const DAY_MS = 86_400_000;

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

/** How far `timeZone`'s clock is ahead of UTC at `instant`, in ms. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  let formatter = offsetFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    offsetFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second")
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/**
 * The earliest calendar day anywhere on Earth at `instant` (the day in
 * UTC−12, `Etc/GMT+12` — the POSIX sign is inverted), as UTC midnight.
 *
 * For server code that decides a day boundary without knowing whose day it
 * is (the daily cron runs for every user and stores no time zone): a day
 * before this one has ended everywhere, so a period that ends before it is
 * closed for every user, whatever zone they live in.
 */
export function earliestCalendarDay(instant: Date = new Date()): Date {
  return calendarDayInTimeZone(instant, "Etc/GMT+12");
}
