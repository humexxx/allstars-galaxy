import { describe, expect, it } from "vitest";

import type { PortfolioTransaction } from "@/types/portfolio";

import { holdingsOf } from "./holdings";

const method = (id: string, name: string, monthlyRoi = "0.7000"): PortfolioTransaction["investmentMethod"] =>
  ({ id, name, monthlyRoi }) as PortfolioTransaction["investmentMethod"];

const SAFE = method("m1", "Safe Investment");
const GROWTH = method("m2", "Growth", "2.0000");

const buy = (
  id: string,
  m: PortfolioTransaction["investmentMethod"],
  initialValue: string,
  currentValue: string,
  day: string,
  status: PortfolioTransaction["status"] = "approved"
): PortfolioTransaction =>
  ({
    id,
    type: "buy",
    status,
    total: initialValue,
    initialValue,
    currentValue,
    date: new Date(`${day}T12:00:00Z`),
    sourceTransactionId: null,
    investmentMethod: m,
  }) as PortfolioTransaction;

const withdrawal = (
  id: string,
  from: PortfolioTransaction,
  total: string,
  status: PortfolioTransaction["status"] = "approved"
): PortfolioTransaction =>
  ({
    id,
    type: "withdrawal",
    status,
    total,
    initialValue: null,
    currentValue: null,
    date: new Date("2026-11-01T12:00:00Z"),
    sourceTransactionId: from.id,
    investmentMethod: from.investmentMethod,
  }) as PortfolioTransaction;

describe("holdingsOf", () => {
  it("is one holding per method, with what was put in, what it is worth and what it earned", () => {
    const [safe, ...rest] = holdingsOf([
      buy("b", SAFE, "1700.00", "1836.17", "2026-01-10"),
      buy("a", SAFE, "5000.00", "5700.00", "2025-09-01"),
    ]);

    expect(rest).toEqual([]);
    expect(safe).toMatchObject({
      id: "m1",
      kind: "method",
      name: "Safe Investment",
      value: 7536.17,
      share: 1,
      contributed: 6700,
      withdrawn: 0,
      gain: 836.17,
      monthlyRoi: 0.7,
      nextCredit: 52.75,
    });
    expect(safe.gainPercent).toBeCloseTo(12.48, 2);
    expect(safe.lots.map((l) => [l.id, l.contributed, l.value, l.gain])).toEqual([
      ["a", 5000, 5700, 700],
      ["b", 1700, 1836.17, 136.17],
    ]);
  });

  it("orders by value and gives each its share", () => {
    const holdings = holdingsOf([
      buy("a", SAFE, "1000.00", "1000.00", "2026-01-01"),
      buy("b", GROWTH, "3000.00", "3000.00", "2026-01-01"),
    ]);
    expect(holdings.map((h) => [h.name, h.share, h.nextCredit])).toEqual([
      ["Growth", 0.75, 60],
      ["Safe Investment", 0.25, 7],
    ]);
  });

  it("counts a withdrawal as money taken out of the holding, not as a loss", () => {
    const source = buy("a", SAFE, "1000.00", "650.00", "2026-01-01");
    const [safe] = holdingsOf([
      source,
      withdrawal("w1", source, "400.00"),
      withdrawal("w2", source, "999.00", "pending"),
    ]);
    expect(safe).toMatchObject({ value: 650, contributed: 1000, withdrawn: 400, gain: 50 });
    expect(safe.lots[0]).toMatchObject({ withdrawn: 400, gain: 50 });
  });

  it("holds nothing in a method that is pending or drained", () => {
    const drained = buy("d", GROWTH, "500.00", "0.00", "2026-01-01", "closed");
    expect(
      holdingsOf([
        buy("p", SAFE, "900.00", "0", "2026-01-01", "pending"),
        drained,
        withdrawal("w", drained, "510.00"),
      ])
    ).toEqual([]);
  });

  it("keeps a drained contribution inside a method that still holds money", () => {
    const drained = buy("d", SAFE, "500.00", "0.00", "2026-01-01", "closed");
    const [safe] = holdingsOf([
      drained,
      withdrawal("w", drained, "510.00"),
      buy("a", SAFE, "1000.00", "1010.00", "2026-02-01"),
    ]);
    expect(safe).toMatchObject({ value: 1010, contributed: 1500, withdrawn: 510, gain: 20, nextCredit: 7.07 });
    expect(safe.lots).toHaveLength(2);
  });
});
