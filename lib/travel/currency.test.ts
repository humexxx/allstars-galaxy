import { describe, expect, it } from "vitest";

import { currencyOf, formatRate, isForeign, paidAmount, rateOf, tripRates } from "./currency";
import { itemCost, tripCost } from "./pricing";
import { splitTrip, type SplitItem, type SplitMember } from "./split";

const EUR = { currency: "EUR", exchangeRate: "1.10000000" };

describe("rateOf", () => {
  it("is one for a row in the trip's own currency", () => {
    expect(rateOf({})).toBe(1);
    expect(rateOf({ currency: null, exchangeRate: "1.5" })).toBe(1);
  });

  it("reads the rate of a row in another currency", () => {
    expect(rateOf(EUR)).toBeCloseTo(1.1);
  });

  it("never multiplies by a rate that is missing, zero or not a number", () => {
    expect(rateOf({ currency: "EUR", exchangeRate: null })).toBe(1);
    expect(rateOf({ currency: "EUR", exchangeRate: "0" })).toBe(1);
    expect(rateOf({ currency: "EUR", exchangeRate: "abc" })).toBe(1);
  });
});

describe("currencyOf and isForeign", () => {
  it("falls back to the trip's currency", () => {
    expect(currencyOf({}, "USD")).toBe("USD");
    expect(currencyOf(EUR, "USD")).toBe("EUR");
    expect(isForeign({}, "USD")).toBe(false);
    expect(isForeign(EUR, "USD")).toBe(true);
    expect(isForeign({ currency: "USD", exchangeRate: "1" }, "USD")).toBe(false);
  });
});

describe("paidAmount", () => {
  it("converts a payment made in another currency", () => {
    expect(paidAmount({ amount: "113.00", ...EUR })).toBeCloseTo(124.3);
    expect(paidAmount({ amount: "2000.00" })).toBe(2000);
  });
});

describe("tripRates", () => {
  it("lists each other currency once, with its rate", () => {
    expect(tripRates([{}, EUR, { currency: "EUR", exchangeRate: "1.1" }, { currency: "EGP", exchangeRate: "0.02" }])).toEqual({
      EUR: 1.1,
      EGP: 0.02,
    });
  });
});

describe("formatRate", () => {
  it("keeps six significant figures, whatever the size of the rate", () => {
    expect(formatRate(1.1)).toBe("1.1");
    expect(formatRate(1.069222)).toBe("1.06922");
    expect(formatRate(473.861154)).toBe("473.861");
    // One colón, one peso: four decimals of these would be a fifth off.
    expect(formatRate(0.00211032)).toBe("0.00211032");
    expect(formatRate(0.00024)).toBe("0.00024");
    // Never more decimals than a saved rate takes, never an exponent.
    expect(formatRate(0.000720772668)).toBe("0.00072077");
    expect(formatRate(1 / 25432.5)).toBe("0.00003932");
    expect(formatRate(100)).toBe("100");
  });
});

describe("an item priced in another currency", () => {
  const item = {
    price: "100.00",
    priceMax: "200.00",
    priceUnit: "per_person" as const,
    scheduledOn: null,
    endsOn: null,
    ...EUR,
  };

  it("costs the trip its price at the rate, the unit price staying as typed", () => {
    const cost = itemCost(item, 2);
    expect(cost.unitLow).toBe(100);
    expect(cost.rate).toBeCloseTo(1.1);
    expect(cost.low).toBeCloseTo(220);
    expect(cost.high).toBeCloseTo(440);
  });

  it("adds to the trip total in the trip's currency", () => {
    const plain = { price: "50.00", priceMax: null, priceUnit: "total" as const, scheduledOn: null, endsOn: null };
    expect(tripCost([item, plain], 2).low).toBeCloseTo(270);
  });

  it("leaves nothing owed when it is paid in full in its own currency", () => {
    const members: SplitMember[] = [
      { id: "a", name: "Ana", sharePercent: null },
      { id: "b", name: "Bea", sharePercent: null },
    ];
    const gear: SplitItem = { ...item, priceMax: null, price: "113.00", id: "gear", title: "Gear", payerIds: [] };
    const pass: SplitItem = {
      ...item,
      priceMax: null,
      price: "4434.00",
      priceUnit: "total",
      id: "pass",
      title: "Pass",
      payerIds: ["a", "b"],
    };
    const [ana] = splitTrip([gear, pass], members);
    const paid = paidAmount({ amount: "113.00", ...EUR }) + paidAmount({ amount: "2217.00", ...EUR });
    expect(ana.owedLow).toBeCloseTo(paid);
    expect(ana.owedLow).toBeCloseTo((113 + 2217) * 1.1);
  });
});

describe("an item that is still a maybe", () => {
  const maybe = {
    price: "450.00",
    priceMax: null,
    priceUnit: "per_person" as const,
    scheduledOn: null,
    endsOn: null,
    tentative: true,
    currency: "GBP",
    exchangeRate: "1.25",
  };

  it("counts in no total, and still says what it would add", () => {
    const cost = itemCost(maybe, 2);
    expect(cost.low).toBe(0);
    expect(cost.maybe).toEqual({ low: 1125, high: 1125 });
    expect(tripCost([maybe], 2).high).toBe(0);
  });

  it("is on nobody's share", () => {
    const members: SplitMember[] = [{ id: "a", name: "Ana", sharePercent: null }];
    const [ana] = splitTrip([{ ...maybe, id: "w", title: "Wing walk", payerIds: [] }], members);
    expect(ana.owedHigh).toBe(0);
    expect(ana.lines).toHaveLength(0);
  });
});
