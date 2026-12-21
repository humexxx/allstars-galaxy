import { describe, expect, it } from "vitest";

import { tintStrength } from "./journal-calendar";

describe("tintStrength", () => {
  it("leaves a flat day, or a month with nothing in it, untinted", () => {
    expect(tintStrength(0, 500)).toBe(0);
    expect(tintStrength(120, 0)).toBe(0);
  });

  it("deepens in three steps against the month's biggest day, either sign", () => {
    expect(tintStrength(100, 900)).toBe(1);
    expect(tintStrength(-450, 900)).toBe(2);
    expect(tintStrength(900, 900)).toBe(3);
    expect(tintStrength(-700, 900)).toBe(3);
  });
});
