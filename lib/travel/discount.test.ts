import { describe, expect, it } from "vitest";

import { formatDiscount, paidFromPercent, parsePercent, percentFromPaid } from "./discount";

describe("trip discounts", () => {
  it("works the percentage back from what was really paid, to the cent", () => {
    expect(percentFromPaid(230, 184)).toBe(20);
    const third = percentFromPaid(333, 100);
    expect(paidFromPercent(333, third)).toBeCloseTo(100, 4);
  });

  it("reads paying the full price or more as no discount", () => {
    expect(percentFromPaid(200, 200)).toBe(0);
    expect(percentFromPaid(200, 250)).toBe(0);
    expect(percentFromPaid(0, 50)).toBe(0);
  });

  it("keeps a typed percentage inside 0–100 and a blank as none", () => {
    expect(parsePercent("")).toBeNull();
    expect(parsePercent("abc")).toBeNull();
    expect(parsePercent("150")).toBe(100);
    expect(parsePercent("12.5")).toBe(12.5);
  });

  it("prints a percentage without decimals it does not need", () => {
    expect(formatDiscount(20)).toBe("20%");
    expect(formatDiscount(33.333333)).toBe("33.33%");
  });
});
