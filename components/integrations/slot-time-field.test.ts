import { describe, expect, it } from "vitest";

import { freeAt, groupSlotsByHour } from "./slot-time-field";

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

describe("freeAt", () => {
  const barber = (name: string, ...hours: string[]) => ({ id: name, name, slots: hours.map((hour) => ({ hour, price: 1 })) });
  const barbers = [barber("1-CARLOS", "09:00", "09:15"), barber("2-MINOR", "09:00"), barber("3-ENMANUEL", "09:00")];

  it("names the barbers free at a time", () => {
    expect(freeAt(barbers, "09:15")).toBe("Carlos");
    expect(freeAt(barbers.slice(0, 2), "09:00")).toBe("Carlos, Minor");
  });

  it("counts them past two", () => {
    expect(freeAt(barbers, "09:00")).toBe("3 barbers");
  });
});
