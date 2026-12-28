import { describe, expect, it } from "vitest";

import {
  formatProjectionMonth,
  calendarDayInTimeZone,
  earliestCalendarDay,
  endOfDayInTimeZone,
  isValidTimeZone,
  todayInTimeZone,
  formatDateTime,
  formatDay,
  formatDayRange,
  formatLongWeekdayDay,
  formatMonth,
  formatShortDay,
  formatWeekdayDay,
  toDay,
  localDayOf,
  dateFromDay,
  utcDayToLocal,
  localDayToUtc,
} from "./date";
import { formatCurrencyCompact } from "./format";

describe("toDay", () => {
  it("reads a date-only string as a local calendar day", () => {
    const d = toDay("2026-03-08");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 8]);
  });

  it("keeps instants as instants", () => {
    const iso = "2026-03-08T12:00:00.000Z";
    expect(toDay(iso).toISOString()).toBe(iso);
  });
});

describe("date formatters", () => {
  it("formats the standard single-day shapes", () => {
    expect(formatDay("2026-09-03")).toBe("Sep 3, 2026");
    expect(formatShortDay("2026-09-03")).toBe("Sep 3");
    expect(formatWeekdayDay("2026-09-03")).toBe("Thu, Sep 3");
    expect(formatLongWeekdayDay("2026-09-03")).toBe("Thursday, Sep 3");
    expect(formatMonth("2026-09-03")).toBe("Sep 2026");
  });

  it("collapses ranges by shared month and year", () => {
    expect(formatDayRange("2026-09-03", "2026-09-10")).toBe("Sep 3 – 10, 2026");
    expect(formatDayRange("2026-09-28", "2026-10-02")).toBe("Sep 28 – Oct 2, 2026");
    expect(formatDayRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 – Jan 2, 2027");
    expect(formatDayRange("2026-09-03", null)).toBe("Sep 3, 2026");
    expect(formatDayRange("2026-09-03", "2026-09-03")).toBe("Sep 3, 2026");
  });
});

describe("formatCurrencyCompact", () => {
  it("abbreviates thousands and millions", () => {
    expect(formatCurrencyCompact(950)).toBe("$950");
    expect(formatCurrencyCompact(350_000)).toBe("$350k");
    expect(formatCurrencyCompact(1_250)).toBe("$1.3k");
    expect(formatCurrencyCompact(1_500_000)).toBe("$1.5M");
    expect(formatCurrencyCompact(-2_000)).toBe("-$2k");
  });
});

describe("today in the reader's time zone (F25)", () => {
  // 2026-09-30 22:30 UTC — still Sep 30 in London's UTC, already Oct 1 in Madrid.
  const instant = new Date(Date.UTC(2026, 8, 30, 22, 30));

  it("resolves the calendar day in the given zone, as UTC midnight", () => {
    expect(todayInTimeZone("Europe/Madrid", instant)).toEqual(new Date(Date.UTC(2026, 9, 1)));
    expect(todayInTimeZone("America/Mexico_City", instant)).toEqual(new Date(Date.UTC(2026, 8, 30)));
  });

  it("falls back to UTC for a missing or unknown zone", () => {
    expect(todayInTimeZone(null, instant)).toEqual(new Date(Date.UTC(2026, 8, 30)));
    expect(todayInTimeZone("Not/AZone", instant)).toEqual(new Date(Date.UTC(2026, 8, 30)));
    expect(isValidTimeZone("Europe/Madrid")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });

  it("reads a stored instant (a plan's createdAt) as the reader's day", () => {
    expect(calendarDayInTimeZone(instant, "Asia/Tokyo")).toEqual(new Date(Date.UTC(2026, 9, 1)));
  });
});

describe("earliestCalendarDay", () => {
  const U = (y: number, m: number, d: number, h = 0): Date => new Date(Date.UTC(y, m - 1, d, h));

  it("is the day in UTC−12: behind UTC until noon UTC", () => {
    expect(earliestCalendarDay(U(2026, 10, 1, 0))).toEqual(U(2026, 9, 30));
    expect(earliestCalendarDay(U(2026, 10, 1, 11))).toEqual(U(2026, 9, 30));
    expect(earliestCalendarDay(U(2026, 10, 1, 12))).toEqual(U(2026, 10, 1));
  });

  it("is never later than the day in any real zone", () => {
    const instant = U(2026, 10, 1, 3);
    for (const zone of ["Pacific/Pago_Pago", "America/Los_Angeles", "UTC", "Pacific/Kiritimati"]) {
      expect(earliestCalendarDay(instant).getTime()).toBeLessThanOrEqual(
        calendarDayInTimeZone(instant, zone).getTime()
      );
    }
  });
});

describe("formatting an instant in the reader's zone", () => {
  // 02:30 UTC on Oct 1 is still the evening of Sep 30 in Costa Rica (UTC−6).
  const instant = new Date("2026-10-01T02:30:00Z");

  it("names the reader's day, not the server's", () => {
    expect(formatDay(instant, "UTC")).toBe("Oct 1, 2026");
    expect(formatDay(instant, "America/Costa_Rica")).toBe("Sep 30, 2026");
    expect(formatShortDay(instant, "America/Costa_Rica")).toBe("Sep 30");
    expect(formatDateTime(instant, "America/Costa_Rica")).toBe("Sep 30, 2026, 8:30 PM");
  });

  it("leaves a date-only value on the calendar day it names", () => {
    expect(formatDay("2026-03-08", "America/Costa_Rica")).toBe("Mar 8, 2026");
    expect(formatDay("2026-03-08", "Asia/Tokyo")).toBe("Mar 8, 2026");
  });
});

describe("endOfDayInTimeZone", () => {
  it("ends the day on the reader's clock, not Greenwich's", () => {
    expect(endOfDayInTimeZone("2027-01-16", "UTC").toISOString()).toBe(
      "2027-01-16T23:59:59.999Z"
    );
    // West of Greenwich the reader's evening is the next UTC morning.
    expect(endOfDayInTimeZone("2027-01-16", "America/Los_Angeles").toISOString()).toBe(
      "2027-01-17T07:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2027-01-16", "America/Costa_Rica").toISOString()).toBe(
      "2027-01-17T05:59:59.999Z"
    );
    // East of it, the day is over before UTC's is.
    expect(endOfDayInTimeZone("2027-01-16", "Asia/Tokyo").toISOString()).toBe(
      "2027-01-16T14:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2027-01-16", "Asia/Kolkata").toISOString()).toBe(
      "2027-01-16T18:29:59.999Z"
    );
  });

  it("is the last moment that still reads as that day there", () => {
    const end = endOfDayInTimeZone("2027-01-16", "America/Los_Angeles");
    expect(formatShortDay(end, "America/Los_Angeles")).toBe("Jan 16");
    expect(formatShortDay(new Date(end.getTime() + 1), "America/Los_Angeles")).toBe("Jan 17");
  });

  it("uses the offset in force that evening across a DST change", () => {
    // New York springs forward at 2am on Mar 8 and falls back on Nov 1.
    expect(endOfDayInTimeZone("2026-03-07", "America/New_York").toISOString()).toBe(
      "2026-03-08T04:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2026-03-08", "America/New_York").toISOString()).toBe(
      "2026-03-09T03:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2026-11-01", "America/New_York").toISOString()).toBe(
      "2026-11-02T04:59:59.999Z"
    );
    // Auckland springs forward in the small hours of Sep 27, between where
    // the first guess lands and the answer for the day before.
    expect(endOfDayInTimeZone("2026-09-26", "Pacific/Auckland").toISOString()).toBe(
      "2026-09-26T11:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2026-09-27", "Pacific/Auckland").toISOString()).toBe(
      "2026-09-27T10:59:59.999Z"
    );
    // Chile changes its clocks at 24:00. Falling back repeats 23:00–23:59 of
    // Apr 3, and the day ends after the second pass; springing forward skips
    // Sep 6's first hour, so Sep 5 still ends at its own midnight.
    expect(endOfDayInTimeZone("2027-04-03", "America/Santiago").toISOString()).toBe(
      "2027-04-04T03:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2026-09-05", "America/Santiago").toISOString()).toBe(
      "2026-09-06T03:59:59.999Z"
    );
  });

  it("falls back to UTC for a missing or unknown zone", () => {
    expect(endOfDayInTimeZone("2027-01-16", null).toISOString()).toBe(
      "2027-01-16T23:59:59.999Z"
    );
    expect(endOfDayInTimeZone("2027-01-16", "Not/AZone").toISOString()).toBe(
      "2027-01-16T23:59:59.999Z"
    );
  });
});

describe("formatProjectionMonth", () => {
  it("marks the year so a month never reads as a day", () => {
    expect(formatProjectionMonth(new Date(Date.UTC(2026, 10, 1)))).toBe("Nov ’26");
    expect(formatProjectionMonth(new Date(Date.UTC(2027, 0, 1)))).toBe("Jan ’27");
  });
});

describe("localDayOf", () => {
  it("prints the local calendar day, zero-padded", () => {
    expect(localDayOf(new Date(2026, 2, 8, 23, 59))).toBe("2026-03-08");
    expect(localDayOf(new Date(2027, 0, 1))).toBe("2027-01-01");
  });
});

describe("dateFromDay", () => {
  it("reads a calendar day as local midnight by default", () => {
    const d = dateFromDay("2026-03-08");
    expect(d && [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 8, 0]);
  });

  it("reads it at local noon when asked", () => {
    expect(dateFromDay("2026-03-08", { at: "noon" })?.getHours()).toBe(12);
  });

  it("is null for anything that is not a calendar day", () => {
    expect(dateFromDay(null)).toBeNull();
    expect(dateFromDay(undefined)).toBeNull();
    expect(dateFromDay("")).toBeNull();
    expect(dateFromDay("2026-03")).toBeNull();
    expect(dateFromDay("2026-03-08T00:00:00Z")).toBeNull();
  });

  it("round-trips with localDayOf", () => {
    const d = dateFromDay("2026-11-01");
    expect(d && localDayOf(d)).toBe("2026-11-01");
  });
});

describe("utcDayToLocal / localDayToUtc", () => {
  it("keeps the calendar day across the two encodings", () => {
    const utc = new Date(Date.UTC(2026, 9, 31));
    const local = utcDayToLocal(utc);
    expect([local.getFullYear(), local.getMonth(), local.getDate()]).toEqual([2026, 9, 31]);
    expect(localDayToUtc(local).toISOString()).toBe("2026-10-31T00:00:00.000Z");
  });
});
