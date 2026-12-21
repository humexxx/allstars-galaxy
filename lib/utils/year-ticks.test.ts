import { describe, expect, it } from "vitest";

import { yearMarkedTicks } from "./year-ticks";

const format = (values: string[]): ((value: string) => string) =>
  yearMarkedTicks(
    (v) => `short ${v}`,
    (v) => `year ${v}`,
    values
  );

describe("yearMarkedTicks", () => {
  it("names no year inside one year", () => {
    const values = ["2025-03", "2025-06", "2025-09"];
    expect(values.map(format(values))).toEqual(["short 2025-03", "short 2025-06", "short 2025-09"]);
  });

  it("names the year where it changes from the point before, and nowhere else", () => {
    const values = ["2024-12-30", "2025-01-02", "2025-01-09", "2026-02-01"];
    expect(values.map(format(values))).toEqual([
      "short 2024-12-30",
      "year 2025-01-02",
      "short 2025-01-09",
      "year 2026-02-01",
    ]);
  });

  it("gives the same label whatever order it is asked in, as recharts measures backwards", () => {
    const values = ["2025-11", "2025-12", "2026-01", "2026-02"];
    const tick = format(values);
    const forward = values.map((v) => tick(v));
    const backward = [...values].reverse().map((v) => tick(v)).reverse();
    expect(backward).toEqual(forward);
    expect(tick("2025-12")).toBe("short 2025-12");
    expect(tick("2026-01")).toBe("year 2026-01");
  });
});
