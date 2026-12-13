import { describe, expect, it } from "vitest";

import { performanceSeries, rangeGain, recentGain } from "./performance-series";

const TODAY = new Date("2026-10-01T12:00:00Z");

describe("performanceSeries", () => {
  const txs = [
    { type: "buy" as const, status: "approved" as const, total: "6000.00", date: new Date("2026-02-20T15:00:00Z") },
    { type: "buy" as const, status: "approved" as const, total: "1500.00", date: new Date("2026-07-01T15:00:00Z") },
    { type: "buy" as const, status: "rejected" as const, total: "250.00", date: new Date("2026-08-02T15:00:00Z") },
  ];

  it("treats the service's fabricated $0 points as no history", () => {
    // With no snapshots the service returns two $0 points, which drew a flat
    // zero line under a portfolio holding $7,512.33 and blocked the fallback.
    const dummy = [
      { date: "2026-09-01T00:00:00.000Z", value: 0 },
      { date: TODAY.toISOString(), value: 0 },
    ];

    expect(performanceSeries(dummy, txs, 7512.33, TODAY)).toEqual([
      { date: "2026-02-20T15:00:00.000Z", value: 6000 },
      { date: "2026-07-01T15:00:00.000Z", value: 7500 },
      { date: TODAY.toISOString(), value: 7512.33 },
    ]);
  });

  it("ends on today's live value, not the last snapshot", () => {
    // Snapshots lag the interest applied on the 1st: the chart said 14,010.34
    // beside a 14,012.31 card.
    const snaps = [
      { date: "2026-09-30T23:59:00.000Z", value: 14010.34 },
      { date: TODAY.toISOString(), value: 14010.34 },
    ];

    const out = performanceSeries(snaps, [], 14012.31, TODAY);
    expect(out.at(-1)).toEqual({ date: TODAY.toISOString(), value: 14012.31 });
    expect(out).toHaveLength(2);
  });

  it("returns nothing when there is nothing approved", () => {
    expect(performanceSeries([], [txs[2]], 0, TODAY)).toEqual([]);
  });
});

describe("rangeGain", () => {
  it("does not count deposits as performance", () => {
    // 10,000 on Mar 5, +3,000 and +2,000 deposited, 1,000 withdrawn, now
    // 14,012.31. The chart used to call that "+$4,012.31 (40.1%)".
    const points = [
      { date: "2026-03-05T23:59:00Z", value: 10000 },
      { date: "2026-10-01T12:00:00Z", value: 14012.31 },
    ];
    const flows = [
      { date: "2026-03-05T15:00:00Z", amount: 10000 }, // already in the first point
      { date: "2026-05-12T15:00:00Z", amount: 3000 },
      { date: "2026-08-20T15:00:00Z", amount: 2000 },
      { date: "2026-09-08T15:00:00Z", amount: -1000 },
    ];

    const { gain, percent } = rangeGain(points, flows);
    expect(gain).toBeCloseTo(12.31, 6);
    // Against what was at work: the starting 10,000 plus the 5,000 added.
    expect(percent).toBeCloseTo((12.31 / 15000) * 100, 6);
  });

  it("is zero for a single point", () => {
    expect(rangeGain([{ date: "2026-10-01", value: 5 }], [])).toEqual({ gain: 0, percent: 0 });
  });
});

describe("recentGain", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const day = (iso: string, value: number) => ({ date: `${iso}T00:00:00.000Z`, value });

  it("is the interest of the last 30 days, not what came before", () => {
    const points = [day("2026-10-20", 7000), day("2026-11-10", 7480), day("2026-12-01", 7536.17), day("2026-12-06", 7536.17)];
    const { gain } = recentGain(points, [], now);
    expect(gain).toBeCloseTo(56.17, 2);
  });

  it("leaves a deposit inside the window out of the gain", () => {
    const points = [day("2026-11-10", 1000), day("2026-12-06", 2010)];
    const flows = [{ date: "2026-11-20T00:00:00.000Z", amount: 1000 }];
    expect(recentGain(points, flows, now).gain).toBeCloseTo(10, 2);
  });

  it("is zero with nothing in the window to compare", () => {
    expect(recentGain([day("2026-12-06", 500)], [], now)).toEqual({ gain: 0, percent: 0 });
  });
});
