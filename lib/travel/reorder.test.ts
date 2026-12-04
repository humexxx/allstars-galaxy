import { describe, expect, it } from "vitest";

import { reorderDay, withDayOrder } from "./reorder";

describe("reorderDay", () => {
  it("moves a row down to where it was dropped", () => {
    expect(reorderDay(["a", "b", "c"], ["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
  });

  it("moves a row up", () => {
    expect(reorderDay(["a", "b", "c"], ["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });

  it("leaves the rows off the page in the slots they had", () => {
    // One traveller picked: b and d are not theirs and not on screen.
    expect(reorderDay(["a", "b", "c", "d", "e"], ["a", "c", "e"], "e", "a")).toEqual([
      "e",
      "b",
      "a",
      "d",
      "c",
    ]);
  });

  it("is nothing to save when a row is dropped where it was, or is not on the day", () => {
    expect(reorderDay(["a", "b"], ["a", "b"], "a", "a")).toBeNull();
    expect(reorderDay(["a", "b"], ["a", "b"], "x", "a")).toBeNull();
  });
});

describe("withDayOrder", () => {
  it("re-deals one day and leaves the others where they were", () => {
    const items = ["m1", "s1", "s2", "s3", "u1"].map((id) => ({ id }));

    expect(withDayOrder(items, ["s3", "s1", "s2"]).map((i) => i.id)).toEqual(["m1", "s3", "s1", "s2", "u1"]);
  });
});
