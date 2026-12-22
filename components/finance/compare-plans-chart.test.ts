import { describe, expect, it } from "vitest";

import { compareEmphasis, compareSeriesKey } from "./compare-plans-chart";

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
