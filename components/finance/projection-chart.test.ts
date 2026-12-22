import { describe, expect, it } from "vitest";

import { milestoneLabelRows } from "./projection-chart";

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
