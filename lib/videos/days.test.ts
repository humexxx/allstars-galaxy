import { describe, expect, it } from "vitest";

import { videoDay, videoWhen } from "./days";

describe("videoWhen", () => {
  const TODAY = "2026-12-18";

  it("says the hour today and yesterday, on the reader's clock", () => {
    expect(videoWhen("2026-12-18T17:06:00.000Z", TODAY, "America/Costa_Rica")).toEqual({
      label: "Today · 11:06 AM",
      isToday: true,
    });
    // 03:00 UTC is still the evening before in Costa Rica.
    expect(videoWhen("2026-12-18T03:00:00.000Z", TODAY, "America/Costa_Rica")).toEqual({
      label: "Yesterday · 9:00 PM",
      isToday: false,
    });
    expect(videoWhen("2026-12-18T03:00:00.000Z", TODAY, "UTC").isToday).toBe(true);
  });

  it("names the weekday for the rest of the week, then only the date", () => {
    expect(videoWhen("2026-12-14T12:00:00.000Z", TODAY, "UTC").label).toBe("Mon, Dec 14");
    expect(videoWhen("2026-12-12T12:00:00.000Z", TODAY, "UTC").label).toBe("Sat, Dec 12");
    expect(videoWhen("2026-12-11T12:00:00.000Z", TODAY, "UTC").label).toBe("Dec 11");
  });
});

describe("videoDay", () => {
  it("is the reader's calendar day", () => {
    expect(videoDay("2026-12-18T03:00:00.000Z", "America/Costa_Rica")).toBe("2026-12-17");
    expect(videoDay("2026-12-18T03:00:00.000Z", "UTC")).toBe("2026-12-18");
  });
});
