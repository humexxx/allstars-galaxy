import { describe, expect, it } from "vitest";

import { groupSlotsByHour } from "./slot-time-field";

describe("groupSlotsByHour", () => {
  it("groups consecutive slots under their hour, keeping the shop's order", () => {
    const slots = ["09:00", "09:15", "10:30", "12:00", "12:15", "13:00"].map((hour) => ({ hour, price: 1 }));
    expect(groupSlotsByHour(slots).map((g) => [g.hour, g.slots.map((s) => s.hour)])).toEqual([
      [9, ["09:00", "09:15"]],
      [10, ["10:30"]],
      [12, ["12:00", "12:15"]],
      [13, ["13:00"]],
    ]);
  });

  it("returns nothing for a day with no slots", () => {
    expect(groupSlotsByHour([])).toEqual([]);
  });
});
