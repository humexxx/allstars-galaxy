import { describe, expect, it } from "vitest";

import { formatColones, formatSlotHour, prettyBarberName, prettyServiceName } from "./format";

describe("integration formatting", () => {
  it("writes colones without decimals", () => {
    expect(formatColones(7700)).toBe("₡7,700");
    expect(formatColones(7700)).not.toMatch(/\./);
  });

  it("turns the shop's 24-hour times into AM/PM", () => {
    expect(formatSlotHour("09:15")).toBe("9:15 AM");
    expect(formatSlotHour("12:00")).toBe("12:00 PM");
    expect(formatSlotHour("18:30")).toBe("6:30 PM");
    expect(formatSlotHour("00:45")).toBe("12:45 AM");
  });

  it("sentence-cases the shop's capitals", () => {
    expect(prettyServiceName("CORTE Y BARBA")).toBe("Corte y barba");
    expect(prettyServiceName("ALISET Y CORTE DE CABELLO")).toBe("Aliset y corte de cabello");
  });

  it("drops the shop's numbering from a barber's name", () => {
    expect(prettyBarberName("1-CARLOS")).toBe("Carlos");
    expect(prettyBarberName("12 - JOSÉ LUIS")).toBe("José luis");
    expect(prettyBarberName("Minor")).toBe("Minor");
  });
});
