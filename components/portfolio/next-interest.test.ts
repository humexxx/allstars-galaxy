import { describe, expect, it } from "vitest";

import { monthlyCredit, nextInterest } from "./next-interest";

const buy = (currentValue: string, monthlyRoi = "0.7000", id = "m1", status = "approved", type = "buy") =>
  ({
    type,
    status,
    currentValue,
    investmentMethod: { id, name: id === "m1" ? "Safe Investment" : "Growth", monthlyRoi },
  }) as Parameters<typeof nextInterest>[0][number];

describe("nextInterest", () => {
  it("credits each buy at its method's rate on the 1st of next month", () => {
    expect(nextInterest([buy("5000.00"), buy("2536.17")], "2026-12-06")).toEqual({
      day: "2027-01-01",
      amount: 52.75,
      methods: [{ name: "Safe Investment", monthlyRoi: 0.7 }],
    });
  });

  it("names every method paying, biggest credit first", () => {
    const next = nextInterest([buy("1000.00"), buy("1000.00", "2.0000", "m2")], "2026-06-30");
    expect(next?.day).toBe("2026-07-01");
    expect(next?.amount).toBe(27);
    expect(next?.methods.map((m) => m.name)).toEqual(["Growth", "Safe Investment"]);
  });

  it("leaves out what earns nothing: pending, withdrawals, drained buys", () => {
    expect(
      nextInterest([buy("1000.00", "0.7000", "m1", "pending"), buy("0.00"), buy("500.00", "0.7000", "m1", "approved", "withdrawal")], "2026-12-06")
    ).toBeNull();
  });
});

describe("monthlyCredit", () => {
  it("rounds a half cent up, as the monthly run's numeric rounding does", () => {
    expect(monthlyCredit(8.2, 7.5)).toBe(0.62);
    expect(monthlyCredit(66.6, 7.5)).toBe(5);
    expect(monthlyCredit(5000, 0.7)).toBe(35);
    expect(monthlyCredit(2536.17, 0.7)).toBe(17.75);
  });
});
