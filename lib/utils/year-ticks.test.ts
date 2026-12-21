import { describe, expect, it } from "vitest";

import { yearMarkedTicks } from "./year-ticks";

const format = (): ((value: string, index: number) => string) =>
  yearMarkedTicks(
    (v) => `short ${v}`,
    (v) => `year ${v}`
  );

describe("yearMarkedTicks", () => {
  it("names no year inside one year", () => {
    const tick = format();
    expect(["2025-03", "2025-06", "2025-09"].map(tick)).toEqual([
      "short 2025-03",
      "short 2025-06",
      "short 2025-09",
    ]);
  });

  it("names the year on the first tick of each new year only", () => {
    const tick = format();
    expect(["2024-12-30", "2025-01-02", "2025-01-09", "2026-02-01"].map(tick)).toEqual([
      "short 2024-12-30",
      "year 2025-01-02",
      "short 2025-01-09",
      "year 2026-02-01",
    ]);
  });

  it("starts again on every pass recharts makes", () => {
    const tick = format();
    ["2024-11", "2025-01"].forEach(tick);
    expect(tick("2025-02", 0)).toBe("short 2025-02");
    expect(tick("2025-05", 1)).toBe("short 2025-05");
  });
});
