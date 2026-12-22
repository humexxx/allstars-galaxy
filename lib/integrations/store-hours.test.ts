import { describe, expect, it } from "vitest";

import { deliveryHoursLabel, deliveryHoursToday, type DeliveryHours } from "@/lib/integrations/store-hours";

// As Papa John's lists San Joaquín: each night past midnight is a second stretch on the next day.
const HOURS: DeliveryHours[] = [
  { day: "friday", opens: "00:00", closes: "02:00" },
  { day: "friday", opens: "11:00", closes: "24:00" },
  { day: "saturday", opens: "00:00", closes: "02:00" },
  { day: "saturday", opens: "11:00", closes: "24:00" },
  { day: "sunday", opens: "11:00", closes: "22:30" },
];

describe("deliveryHoursToday", () => {
  it("reads a night past midnight as one stretch", () => {
    // Friday 18 Dec 2026, 3 PM in Costa Rica.
    expect(deliveryHoursToday(HOURS, new Date("2026-12-18T21:00:00Z"))).toBe("11 AM – 2 AM");
  });

  it("keeps minutes, and a day that closes before midnight", () => {
    expect(deliveryHoursToday(HOURS, new Date("2026-12-20T18:00:00Z"))).toBe("11 AM – 10:30 PM");
  });

  it("goes by Costa Rica's day, not UTC's", () => {
    // 01:00 UTC on Saturday is still Friday evening in Costa Rica.
    expect(deliveryHoursToday(HOURS, new Date("2026-12-19T01:00:00Z"))).toBe("11 AM – 2 AM");
  });

  it("says nothing for a day without delivery", () => {
    expect(deliveryHoursToday(HOURS, new Date("2026-12-21T18:00:00Z"))).toBeNull();
  });
});

describe("deliveryHoursLabel", () => {
  it("names today's hours during the day", () => {
    expect(deliveryHoursLabel(HOURS, new Date("2026-12-18T21:00:00Z"))).toBe("Delivers today 11 AM – 2 AM");
  });

  it("after midnight, names the night still running rather than the day just begun", () => {
    // Saturday 19 Dec 2026, 1 AM in Costa Rica: Friday's night runs to 2 AM.
    expect(deliveryHoursLabel(HOURS, new Date("2026-12-19T07:00:00Z"))).toBe("Delivers until 2 AM");
  });

  it("moves on to the new day once the night has closed", () => {
    // Saturday 19 Dec 2026, 3 AM in Costa Rica; Saturday's night has no stretch after midnight listed.
    expect(deliveryHoursLabel(HOURS, new Date("2026-12-19T09:00:00Z"))).toBe("Delivers today 11 AM – 12 AM");
  });

  it("keeps the night on a day with no hours of its own", () => {
    const sundayNight = [
      ...HOURS.filter((h) => h.day !== "sunday"),
      { day: "sunday", opens: "11:00", closes: "24:00" },
      { day: "monday", opens: "00:00", closes: "01:00" },
    ];
    // Monday 21 Dec 2026, 12:30 AM in Costa Rica.
    expect(deliveryHoursLabel(sundayNight, new Date("2026-12-21T06:30:00Z"))).toBe("Delivers until 1 AM");
  });

  it("reads a store open around the clock as today's hours", () => {
    const always: DeliveryHours[] = [{ day: "friday", opens: "00:00", closes: "24:00" }];
    expect(deliveryHoursLabel(always, new Date("2026-12-18T12:00:00Z"))).toBe("Delivers today 12 AM – 12 AM");
  });

  it("does not read an early opening as a night carried over", () => {
    const early: DeliveryHours[] = [{ day: "friday", opens: "00:00", closes: "10:00" }];
    expect(deliveryHoursLabel(early, new Date("2026-12-18T12:00:00Z"))).toBe("Delivers today 12 AM – 10 AM");
  });

  it("says when the store does not deliver today", () => {
    expect(deliveryHoursLabel(HOURS, new Date("2026-12-21T18:00:00Z"))).toBe("Not delivering today");
  });
});
