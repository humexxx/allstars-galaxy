import { describe, expect, it } from "vitest";

import {
  compareEmphasis,
  compareSeriesKey,
  formatProjectedMoney,
  formatProjectedSigned,
  milestoneLabelRows,
} from "./projection-chart";

describe("milestone label rows", () => {
  it("keeps labels with room between them on one row", () => {
    expect(
      milestoneLabelRows([
        { px: 20, text: "$7.5k" },
        { px: 120, text: "$20k" },
        { px: 220, text: "$50k" },
      ])
    ).toEqual([0, 0, 0]);
  });

  it("steps a label up a row when the one before it is in the way", () => {
    expect(
      milestoneLabelRows([
        { px: 100, text: "$50k" },
        { px: 112, text: "$100k" },
        { px: 160, text: "$250k" },
      ])
    ).toEqual([0, 1, 0]);
  });

  it("leaves a label out only when both rows are taken there", () => {
    expect(
      milestoneLabelRows([
        { px: 100, text: "$100k" },
        { px: 104, text: "$250k" },
        { px: 108, text: "$500k" },
      ])
    ).toEqual([0, 1, null]);
  });
});

describe("projected money", () => {
  it("reads a forecast in whole dollars", () => {
    expect(formatProjectedMoney(184_302.17)).toBe("$184,302");
    expect(formatProjectedMoney(-52_102.5)).toBe("-$52,102");
  });

  it("prints a sliver of zero as zero, never as -$0", () => {
    expect(formatProjectedMoney(-0.4)).toBe("$0");
    expect(formatProjectedSigned(-0.4)).toBe("$0");
  });

  it("signs a difference in whole dollars", () => {
    expect(formatProjectedSigned(1_204.6)).toBe("+$1,205");
    expect(formatProjectedSigned(-310.2)).toBe("-$310");
  });
});

describe("compare series keys", () => {
  it("are CSS-safe and follow the plan, not its place in the list", () => {
    const id = "3f2a9c1e-0b7d-4e55-9a21-6c8d0f4b7e10";
    expect(compareSeriesKey(id)).toBe("plan3f2a9c1e0b7d4e559a216c8d0f4b7e10");
    expect(compareSeriesKey(id)).toMatch(/^[A-Za-z][A-Za-z0-9]*$/);
  });
});

describe("compare emphasis", () => {
  const main = { id: "a", isMain: true };
  const other = { id: "b", isMain: false };

  it("puts the main plan forward while nothing is pointed at", () => {
    expect(compareEmphasis(main, null)).toEqual({ dimmed: false, emphasised: true });
    expect(compareEmphasis(other, null)).toEqual({ dimmed: false, emphasised: false });
  });

  it("brings the plan pointed at forward and fades every other back", () => {
    expect(compareEmphasis(other, "b")).toEqual({ dimmed: false, emphasised: true });
    expect(compareEmphasis(main, "b")).toEqual({ dimmed: true, emphasised: false });
  });
});
