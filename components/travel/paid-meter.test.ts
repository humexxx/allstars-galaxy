import { describe, expect, it } from "vitest";

import { estimateBand, paidMeter } from "./paid-meter";
import { tripMoneyCount } from "./paid-so-far";

describe("paidMeter", () => {
  it("runs the track to the high estimate and marks where the low one falls", () => {
    expect(paidMeter(500, 800, 1000)).toEqual({ fill: 50, low: 80 });
  });

  it("does not read full while every estimate landing high would still leave money owed", () => {
    const meter = paidMeter(800, 800, 1000);
    expect(meter.fill).toBe(80);
    expect(meter.fill).toBe(meter.low);
  });

  it("caps at full, and has no band when the estimate is one figure", () => {
    expect(paidMeter(1200, 1000, 1000)).toEqual({ fill: 100, low: 100 });
  });

  it("never divides by nothing: a trip with nothing owed is empty, or full once anything is paid", () => {
    expect(paidMeter(0, 0, 0)).toEqual({ fill: 0, low: 100 });
    expect(paidMeter(50, 0, 0)).toEqual({ fill: 100, low: 100 });
  });
});

describe("estimateBand", () => {
  it("tints the track from the low estimate on, in the fill's own colour", () => {
    expect(estimateBand(80)?.backgroundImage).toBe(
      "linear-gradient(to right, transparent 80%, color-mix(in oklab, var(--primary) 22%, transparent) 80%)"
    );
  });

  it("draws nothing when there is no stretch between the two", () => {
    expect(estimateBand(100)).toBeUndefined();
  });
});

describe("tripMoneyCount", () => {
  it("counts in whole units and lands on the exact amount", () => {
    const format = tripMoneyCount(1234.56, "USD");
    expect(format(617.31)).toBe("$617");
    expect(format(1234.56)).toBe("$1,234.56");
    expect(format(1234.5600001)).toBe("$1,234.56");
  });
});
