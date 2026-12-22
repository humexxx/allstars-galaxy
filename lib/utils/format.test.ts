import { describe, expect, it } from "vitest";

import {
  formatCurrency,
  formatCurrencyCompact,
  formatSignedWholeCurrency,
  formatWholeCurrency,
  moneySign,
  ordinal,
  roundCents,
} from "./format";

describe("formatCurrencyCompact", () => {
  it("chooses the unit after rounding (999,960 → $1M, 999.6 → $1k)", () => {
    expect(formatCurrencyCompact(999_960)).toBe("$1M");
    expect(formatCurrencyCompact(999_949)).toBe("$999.9k");
    expect(formatCurrencyCompact(999.6)).toBe("$1k");
    expect(formatCurrencyCompact(9_960)).toBe("$10k");
    expect(formatCurrencyCompact(1_960_000)).toBe("$2M");
  });

  it("never prints a sign in front of zero", () => {
    expect(formatCurrencyCompact(-0.004)).toBe("$0");
    expect(formatCurrencyCompact(-0.4)).toBe("$0");
    expect(formatCurrencyCompact(-1_200)).toBe("-$1.2k");
  });
});

describe("formatCurrency", () => {
  it("formats a float leftover that rounds to zero as $0.00, not −$0.00", () => {
    expect(formatCurrency(0.3 - (0.1 + 0.2))).toBe("$0.00");
    expect(formatCurrency(-0.004)).toBe("$0.00");
    expect(formatCurrency(-0.005)).toBe("$0.00");
    expect(formatCurrency(-0.006)).toBe("-$0.01");
  });
});

describe("cent-precision helpers", () => {
  it("classes sub-cent noise as zero, not a deficit", () => {
    expect(moneySign(0.3 - (0.1 + 0.2))).toBe(0);
    expect(moneySign(-0.01)).toBe(-1);
    expect(moneySign(0.01)).toBe(1);
    expect(Object.is(roundCents(-0.001), 0)).toBe(true);
  });
});

describe("ordinal", () => {
  it("takes st, nd and rd except in the teens", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "101st",
      "111th",
    ]);
  });
});

describe("whole-dollar currency", () => {
  it("reads a forecast in whole dollars", () => {
    expect(formatWholeCurrency(184_302.17)).toBe("$184,302");
    expect(formatWholeCurrency(-52_102.5)).toBe("-$52,102");
  });

  it("prints a sliver of zero as zero, never as -$0", () => {
    expect(formatWholeCurrency(-0.4)).toBe("$0");
    expect(formatSignedWholeCurrency(-0.4)).toBe("$0");
  });

  it("signs a difference in whole dollars", () => {
    expect(formatSignedWholeCurrency(1_204.6)).toBe("+$1,205");
    expect(formatSignedWholeCurrency(-310.2)).toBe("-$310");
  });
});
