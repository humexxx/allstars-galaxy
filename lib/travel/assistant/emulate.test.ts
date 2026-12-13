import { describe, expect, it } from "vitest";

import { travelChangeSetSchema } from "@/schemas/travel-assistant";
import type { TripWithRelations } from "@/types/travel";

import { emulatedChangeSet, emulatedNewTrip } from "./emulate";

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function trip(items: { n: number; day: string | null; price?: string; endsOn?: string }[]): TripWithRelations {
  return {
    id: id(99),
    title: "Lisbon",
    startDate: "2026-10-26",
    endDate: "2026-10-30",
    items: items.map((item, index) => ({
      id: id(item.n),
      title: `Item ${item.n}`,
      scheduledOn: item.day,
      endsOn: item.endsOn ?? null,
      price: item.price ?? null,
      sortOrder: index,
    })),
  } as unknown as TripWithRelations;
}

describe("emulatedChangeSet", () => {
  it("makes one of every kind of change, each on rows of its own, and the tool's schema takes it", () => {
    const set = emulatedChangeSet(
      trip([
        { n: 1, day: "2026-10-26" },
        { n: 2, day: "2026-10-26" },
        { n: 3, day: "2026-10-27", price: "890.00" },
        { n: 4, day: "2026-10-28" },
        { n: 5, day: "2026-10-29" },
      ])
    );
    expect(travelChangeSetSchema.safeParse(set).success).toBe(true);
    expect(set.changes.map((c) => c.op)).toEqual(["reorder_day", "update_item", "update_item", "delete_item", "add_item"]);
    expect(set.changes[0]).toMatchObject({ itemIds: [id(2), id(1)] });
    expect(set.changes[1]).toMatchObject({ itemId: id(3), changes: { price: "979.00", priceMax: null } });
    expect(set.changes[2]).toMatchObject({ itemId: id(4), changes: { scheduledOn: "2026-10-29" } });
    expect(set.changes[3]).toMatchObject({ itemId: id(5) });
    const touched = set.changes.flatMap((c) => ("itemIds" in c ? c.itemIds : "itemId" in c ? [c.itemId] : []));
    expect(new Set(touched).size).toBe(touched.length);
  });

  it("never moves a row past the trip's last day, and only adds to an empty trip", () => {
    const late = emulatedChangeSet(trip([{ n: 1, day: "2026-10-30" }]));
    expect(late.changes.map((c) => c.op)).toEqual(["add_item"]);
    expect(emulatedChangeSet(trip([])).changes).toMatchObject([{ op: "add_item", item: { scheduledOn: "2026-10-27" } }]);
  });
});

describe("emulatedNewTrip", () => {
  it("creates an upcoming trip and fills it, and the tool's schema takes it", () => {
    const set = emulatedNewTrip("2026-12-08");
    const parsed = travelChangeSetSchema.parse(set);

    const [first, ...rest] = parsed.changes;
    expect(first).toMatchObject({ op: "create_trip", trip: { startDate: "2027-01-22", endDate: "2027-01-27" } });
    expect(rest.length).toBeGreaterThan(4);
    for (const change of rest) {
      expect(change).toMatchObject({ op: "add_item", tripRef: first.op === "create_trip" ? first.ref : "" });
      if (change.op !== "add_item") continue;
      expect(change.item.scheduledOn! >= "2027-01-22" && change.item.scheduledOn! <= "2027-01-27").toBe(true);
    }
  });
});
