import { describe, expect, it } from "vitest";

import { cubicBezier, sweepEasing, sweepReachMs } from "./motion-clock";

describe("cubicBezier", () => {
  it("matches CSS's named curves at known points", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 4);
    // CSS `ease` = cubic-bezier(0.25, 0.1, 0.25, 1): about 0.8024 at t = 0.5.
    expect(cubicBezier(0.25, 0.1, 0.25, 1)(0.5)).toBeCloseTo(0.8024, 3);
    expect(sweepEasing(0)).toBe(0);
    expect(sweepEasing(1)).toBe(1);
  });

  it("starts soft: the sweep has barely moved at the first tenth", () => {
    expect(sweepEasing(0.1)).toBeLessThan(0.3);
    expect(sweepEasing(0.5)).toBeGreaterThan(0.8);
  });
});

describe("sweepReachMs", () => {
  it("lands where the eased stroke has reached that share of the width", () => {
    const at = sweepReachMs(0.5, 1000);
    expect(sweepEasing(at / 1000)).toBeCloseTo(0.5, 3);
  });

  it("is early for the start and the full sweep for the end", () => {
    expect(sweepReachMs(0, 900)).toBe(0);
    expect(sweepReachMs(1, 900)).toBe(900);
    expect(sweepReachMs(-1, 900)).toBe(0);
    expect(sweepReachMs(2, 900)).toBe(900);
  });

  it("decelerates: the second half of the width takes longer than the first", () => {
    expect(sweepReachMs(0.5, 900)).toBeLessThan(450);
  });
});
