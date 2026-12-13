import { describe, expect, it } from "vitest";

import { calendarText, parseMonthLabel } from "./sheet-calendar";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

/** A calendar starting in November: a header row, then `count` months of rent and "other". */
function calendar(count: number, other: Record<number, string> = {}): string[][] {
  return [
    ["", "Salidas"],
    ["", "renta", "otros"],
    ...Array.from({ length: count }, (_, i) => [MONTHS[(10 + i) % 12], i < 3 ? "$900.00" : "$1,000.00", other[i] ?? "$0.00"]),
  ];
}

describe("parseMonthLabel", () => {
  it("reads a month in the languages people keep sheets in, short or long", () => {
    expect(parseMonthLabel("ene")).toEqual({ month: 0, year: null });
    expect(parseMonthLabel("Sept.")).toEqual({ month: 8, year: null });
    expect(parseMonthLabel("December")).toEqual({ month: 11, year: null });
    expect(parseMonthLabel("março 2027")).toEqual({ month: 2, year: 2027 });
    expect(parseMonthLabel("Nov-26")).toEqual({ month: 10, year: 2026 });
  });

  it("refuses what is not one month", () => {
    for (const cell of ["", "total", "ma", "jui", "$900.00", "12/2026"]) expect(parseMonthLabel(cell)).toBeNull();
  });
});

describe("calendarText", () => {
  it("leaves a list alone", () => {
    expect(calendarText([["Item", "Amount"], ["Rent", "900"]], { today: "2026-12-09" })).toBeNull();
    expect(calendarText(calendar(11), { today: "2026-12-09" })).toBeNull();
  });

  it("gives each column as stretches from the current month, with the years the sheet left out", () => {
    const text = calendarText(calendar(14), { today: "2026-12-09" });
    expect(text).toContain("Given here: Dec 2026 to Dec 2027 (the sheet writes no year: these were worked out)");
    expect(text).toContain("[B] Salidas > renta: $900.00 Dec 2026 to Jan 2027 · $1,000.00 Feb 2027 to Dec 2027");
    expect(text).toContain("[C] Salidas > otros: $0.00 Dec 2026 to Dec 2027");
    expect(text).not.toContain("Nov 2026");
  });

  it("places the calendar by an amount dated elsewhere, over the guess from today", () => {
    const text = calendarText(calendar(26, { 14: "$7,777.00" }), {
      today: "2026-12-09",
      dated: [{ date: "2027-01-15", amount: 7777 }],
    });
    // Fourteen months after a November is January: the first row is November 2025.
    expect(text).toContain("Given here: Dec 2026 to Dec 2027");
    expect(text).toContain("$7,777.00 Jan 2027");
  });

  it("reads a column that leaves its usual value now and then as its exceptions", () => {
    const other = Object.fromEntries([2, 4, 6, 8, 10, 12, 14].map((i) => [i, "$300.00"]));
    const text = calendarText(calendar(30, other), { today: "2026-11-09" });
    expect(text).toContain("[C] Salidas > otros: $0.00 every month, except $300.00 Jan 2027 · $300.00 Mar 2027");
  });

  it("stops at the months worth reading", () => {
    const text = calendarText(calendar(40), { today: "2026-12-09", monthsAhead: 6 });
    expect(text).toContain("Given here: Dec 2026 to May 2027");
    expect(text).not.toContain("Jun 2027");
  });

  it("keeps the sheet's own years", () => {
    const rows = [["", "renta"], ...Array.from({ length: 12 }, (_, i) => [`${MONTHS[i]} 2027`, "$900.00"])];
    const text = calendarText(rows, { today: "2027-03-02" });
    expect(text).toContain("Given here: Mar 2027 to Dec 2027;");
  });
});
