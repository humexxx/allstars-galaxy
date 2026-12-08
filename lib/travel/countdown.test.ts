import { describe, expect, it } from "vitest";

import { tripCountdown, tripNights } from "./countdown";

const trip = { startDate: "2027-01-12", endDate: "2027-01-16" };

describe("tripCountdown", () => {
  it("counts the days to a trip still to come", () => {
    expect(tripCountdown(trip, "2026-12-08")).toEqual({ figure: "35", unit: "days to go" });
    expect(tripCountdown(trip, "2027-01-11")).toEqual({ figure: "1", unit: "day to go" });
  });

  it("switches to months past ninety-nine days", () => {
    expect(tripCountdown(trip, "2026-10-04")).toEqual({ figure: "3", unit: "months to go" });
    expect(tripCountdown(trip, "2026-10-05")).toEqual({ figure: "99", unit: "days to go" });
  });

  it("says which day a trip under way is on, first and last included", () => {
    expect(tripCountdown(trip, "2027-01-12")).toEqual({ figure: "Day 1", unit: "of 5" });
    expect(tripCountdown(trip, "2027-01-16")).toEqual({ figure: "Day 5", unit: "of 5" });
  });

  it("calls a one-day trip on its day a day trip", () => {
    expect(tripCountdown({ startDate: "2027-01-12", endDate: null }, "2027-01-12")).toEqual({
      figure: "Today",
      unit: "day trip",
    });
  });

  it("counts back from the last day once it is over", () => {
    expect(tripCountdown(trip, "2027-01-17")).toEqual({ figure: "1", unit: "day ago" });
    expect(tripCountdown(trip, "2027-06-15")).toEqual({ figure: "5", unit: "months ago" });
  });
});

describe("tripNights", () => {
  it("counts nights, not days", () => {
    expect(tripNights(trip)).toBe("4 nights");
    expect(tripNights({ startDate: "2027-01-12", endDate: "2027-01-13" })).toBe("1 night");
  });

  it("names a trip with no night a day trip", () => {
    expect(tripNights({ startDate: "2027-01-12", endDate: null })).toBe("Day trip");
    expect(tripNights({ startDate: "2027-01-12", endDate: "2027-01-12" })).toBe("Day trip");
  });
});
