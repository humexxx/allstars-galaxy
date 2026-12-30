import { describe, expect, it } from "vitest";

import { moneyTone } from "./stat-card";

describe("moneyTone", () => {
  it("follows the sign, and leaves a zero neutral", () => {
    expect(moneyTone(12.5)).toBe("positive");
    expect(moneyTone(-0.01)).toBe("negative");
    expect(moneyTone(0)).toBeUndefined();
    expect(moneyTone(-0.001)).toBeUndefined();
  });
});
