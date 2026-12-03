import { beforeEach, describe, expect, it, vi } from "vitest";

// Three reads, each `select().from()[.innerJoin()].where().orderBy()`: the
// trips, then their items and their stops together. Rows are scripted in that order.
const queue: unknown[][] = [];
const select = vi.fn(() => {
  const chain: Record<string, unknown> = {};
  for (const step of ["from", "innerJoin", "where"]) chain[step] = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => Promise.resolve(queue.shift() ?? []));
  return chain;
});
vi.mock("@/db", () => ({ db: { select: () => select() } }));

import { getTravelMap } from "./travel-map-service";

const USER_ID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  queue.length = 0;
  select.mockClear();
});

describe("getTravelMap", () => {
  it("asks for no itinerary, and loads no names, for somebody with no trips", async () => {
    queue.push([]);
    expect(await getTravelMap(USER_ID, "2026-12-03")).toEqual({ trips: {}, countries: {}, regions: {}, unplaced: [] });
    expect(select).toHaveBeenCalledOnce();
  });

  it("places the trips from their destination, their flights and their stops", async () => {
    queue.push(
      [{ id: "t1", title: "Orlando", destination: "Orlando, Florida", startDate: "2027-01-16", endDate: "2027-01-24", color: "var(--chart-2)" }],
      [{ tripId: "t1", title: "Flight home", category: "flight", fromCode: "MCO", toCode: "SJO", scheduledOn: "2027-01-24", roundTrip: false }],
      [{ tripId: "t1", place: "Cozumel, Mexico" }]
    );
    const map = await getTravelMap(USER_ID, "2026-12-03");
    expect(select).toHaveBeenCalledTimes(3);
    expect(Object.keys(map.countries).sort()).toEqual(["CR", "MX", "US"]);
    expect(map.regions["US-FL"]).toEqual({ name: "Florida", tripIds: ["t1"] });
    expect(map.trips.t1).toMatchObject({ state: "upcoming", color: "var(--chart-2)", more: 0 });
  });
});
