import { describe, expect, it } from "vitest";

import type { JournalTrade } from "@/types/trading";

import { tintStrength, tradesOnDay } from "./journal-calendar";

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

describe("tradesOnDay", () => {
  const today = "2026-12-30";
  const trade = (id: string, openedDay: string, closedDay: string | null): JournalTrade =>
    ({ id, openedDay, closedDay }) as JournalTrade;
  const on = (day: string, ...trades: JournalTrade[]): string[] => tradesOnDay(trades, day, today).map((t) => t.id);

  it("lists a trade opened earlier and still open when today is picked", () => {
    expect(on(today, trade("btc", "2026-11-10", null))).toEqual(["btc"]);
  });

  it("does not hold an open trade over days to come, nor before it was opened", () => {
    expect(on("2026-12-31", trade("btc", "2026-11-10", null))).toEqual([]);
    expect(on("2026-11-09", trade("btc", "2026-11-10", null))).toEqual([]);
  });

  it("lists a closed trade from the day it opened to the day it closed", () => {
    const t = trade("eur", "2026-12-10", "2026-12-12");
    expect(["09", "10", "11", "12", "13"].map((d) => on(`2026-12-${d}`, t).length)).toEqual([0, 1, 1, 1, 0]);
  });
});
