import { describe, expect, it } from "vitest";

import { firstName, greeting, msToNextHour } from "./greeting";

describe("greeting", () => {
  it("follows the reader's clock, not the server's", () => {
    const now = new Date("2026-12-03T02:00:00Z");
    expect(greeting("America/Costa_Rica", "Jason", now)).toBe("Good evening, Jason");
    expect(greeting("Europe/Madrid", "Jason", now)).toBe("Good evening, Jason");
    expect(greeting("Asia/Tokyo", "Jason", now)).toBe("Good morning, Jason");
    expect(greeting("UTC", null, new Date("2026-12-03T14:00:00Z"))).toBe("Good afternoon");
  });

  it("counts to the reader's next hour, half-hour zones included", () => {
    const now = new Date("2026-12-03T14:20:30.500Z");
    expect(msToNextHour("UTC", now)).toBe(39 * 60_000 + 29_500);
    // 19:50 in Kolkata: its hour turns ten minutes from now.
    expect(msToNextHour("Asia/Kolkata", now)).toBe(9 * 60_000 + 29_500);
  });

  it("takes the first word of a name", () => {
    expect(firstName("  Yalena  Hume ")).toBe("Yalena");
    expect(firstName("")).toBeNull();
    expect(firstName(undefined)).toBeNull();
  });
});
