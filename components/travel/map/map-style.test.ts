import { describe, expect, it } from "vitest";

import { logVisitSchema } from "@/schemas/travel";

import { areaCount, visitWhen } from "./map-style";

describe("what an area holds", () => {
  it("leaves out the half that is empty", () => {
    expect(areaCount(2)).toBe("2 trips");
    expect(areaCount(0, 1)).toBe("1 visit");
    expect(areaCount(1, 3)).toBe("1 trip · 3 visits");
  });

  it("says when a visit was only as far as it was told", () => {
    expect(visitWhen({ startedOn: null, endedOn: null })).toBeNull();
    expect(visitWhen({ startedOn: "2019-03-04", endedOn: "2019-03-09" })).toContain("2019");
  });
});

describe("logVisitSchema", () => {
  it("needs only the place", () => {
    expect(logVisitSchema.parse({ place: "  Japan " })).toEqual({ place: "Japan", startedOn: null, endedOn: null, note: null });
  });

  it("wants a start for an end, and the end after it", () => {
    expect(logVisitSchema.safeParse({ place: "Japan", endedOn: "2019-03-09" }).success).toBe(false);
    expect(logVisitSchema.safeParse({ place: "Japan", startedOn: "2019-03-09", endedOn: "2019-03-04" }).success).toBe(false);
    expect(logVisitSchema.safeParse({ place: "Japan", startedOn: "2019-03-04", endedOn: "2019-03-09" }).success).toBe(true);
  });
});
