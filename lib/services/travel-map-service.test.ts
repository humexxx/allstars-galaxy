import { beforeEach, describe, expect, it, vi } from "vitest";

// Four reads, each `select().from()[.innerJoin()].where().orderBy()`: the
// trips and the logged visits together, then the trips' items and stops. Rows
// are scripted in that order.
const queue: unknown[][] = [];
const select = vi.fn(() => {
  const chain: Record<string, unknown> = {};
  for (const step of ["from", "innerJoin", "where"]) chain[step] = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => Promise.resolve(queue.shift() ?? []));
  return chain;
});
const insert = vi.fn(() => ({ values: vi.fn(() => Promise.resolve()) }));
vi.mock("@/db", () => ({ db: { select: () => select(), insert: () => insert() } }));

import { getTravelMap } from "./travel-map-service";

const USER_ID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  queue.length = 0;
  select.mockClear();
  insert.mockClear();
});

describe("getTravelMap", () => {
  it("asks for no itinerary, and loads no names, for somebody with no trips", async () => {
    queue.push([], []);
    expect(await getTravelMap(USER_ID, "2026-12-03")).toEqual({ trips: {}, countries: {}, regions: {}, unplaced: [] });
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("places the trips from their destination, their flights and their stops", async () => {
    queue.push(
      [{ id: "t1", title: "Orlando", destination: "Orlando, Florida", startDate: "2027-01-16", endDate: "2027-01-24", color: "var(--chart-2)" }],
      [],
      [{ tripId: "t1", title: "Flight home", category: "flight", fromCode: "MCO", toCode: "SJO", scheduledOn: "2027-01-24", roundTrip: false }],
      [{ tripId: "t1", place: "Cozumel, Mexico" }]
    );
    const map = await getTravelMap(USER_ID, "2026-12-03");
    expect(select).toHaveBeenCalledTimes(4);
    expect(Object.keys(map.countries).sort()).toEqual(["CR", "MX", "US"]);
    expect(map.regions["US-FL"]).toEqual({ name: "Florida", tripIds: ["t1"] });
    expect(map.trips.t1).toMatchObject({ state: "upcoming", color: "var(--chart-2)", more: 0 });
  });

  it("puts a logged visit on the map with no trip behind it, and reads no itinerary for it", async () => {
    const visit = { id: "v1", place: "Tokyo, Japan", startedOn: "2019-03-04", endedOn: null, note: null };
    queue.push([], [visit]);
    const map = await getTravelMap(USER_ID, "2026-12-03");
    expect(select).toHaveBeenCalledTimes(2);
    expect(map.countries.JP).toEqual({ name: "Japan", tripIds: [], visitIds: ["v1"] });
    expect(map.visits).toEqual({ v1: visit });
  });
});

describe("logVisit", () => {
  it("refuses a place the map cannot find, and one that has not happened yet", async () => {
    const { logVisit } = await import("./travel-map-service");
    const visit = { place: "Zzyzx Qwerty", startedOn: null, endedOn: null, note: null };
    expect(await logVisit(USER_ID, visit, "2026-12-03")).toEqual({ error: expect.stringContaining("could not find") });
    expect(await logVisit(USER_ID, { ...visit, place: "Japan", startedOn: "2027-01-01" }, "2026-12-03")).toEqual({
      error: expect.stringContaining("still ahead"),
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it("saves a place it can find and says where that is", async () => {
    const { logVisit } = await import("./travel-map-service");
    const visit = { place: "Miami, Florida", startedOn: null, endedOn: null, note: null };
    expect(await logVisit(USER_ID, visit, "2026-12-03")).toEqual({
      places: [{ country: "US", countryName: "United States of America", regionName: "Florida" }],
    });
    expect(insert).toHaveBeenCalledOnce();
  });
});
