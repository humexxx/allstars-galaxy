import { describe, expect, it } from "vitest";

import { deliveryHoursToday, type DeliveryHours } from "@/lib/integrations/store-hours";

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
