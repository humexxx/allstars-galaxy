import { describe, expect, it } from "vitest";

import { AIRPORTS } from "./data/airports";
import { GAZETTEER } from "./data/gazetteer";
import { areaState, buildTravelMap, tripState, type MapItem, type MapTripRow } from "./map";
import { buildPlaceIndex } from "./places";

const index = buildPlaceIndex(GAZETTEER, AIRPORTS.map(([code, , city]) => [code, city] as const));

const trip = (id: string, destination: string | null, startDate: string, endDate: string | null = null): MapTripRow => ({
  id,
  title: `Trip ${id}`,
  destination,
  startDate,
  endDate,
  color: "var(--chart-1)",
});
const item = (tripId: string, title: string, over: Partial<MapItem> = {}): MapItem => ({
  tripId,
  title,
  category: "activity",
  fromCode: null,
  toCode: null,
  scheduledOn: null,
  roundTrip: false,
  ...over,
});
const flight = (tripId: string, from: string, to: string): MapItem =>
  item(tripId, `Flight ${from} → ${to}`, { category: "flight", fromCode: from, toCode: to });

describe("tripState", () => {
  it("is upcoming until its first day, current through its last, past after", () => {
    const week = { startDate: "2027-01-12", endDate: "2027-01-16" };
    expect(tripState(week, "2027-01-11")).toBe("upcoming");
    expect(tripState(week, "2027-01-12")).toBe("current");
    expect(tripState(week, "2027-01-16")).toBe("current");
    expect(tripState(week, "2027-01-17")).toBe("past");
    expect(tripState({ startDate: "2027-01-12", endDate: null }, "2027-01-13")).toBe("past");
  });
});

describe("areaState", () => {
  it("is visited once any trip there has begun, upcoming while all are planned, nothing with none", () => {
    expect(areaState(["upcoming", "past"])).toBe("visited");
    expect(areaState(["current"])).toBe("visited");
    expect(areaState(["upcoming", "upcoming"])).toBe("upcoming");
    expect(areaState([])).toBeNull();
  });
});

describe("buildTravelMap", () => {
  const TODAY = "2026-12-03";
  const trips = [
    trip("lisbon", "Lisbon, Portugal", "2026-10-26", "2026-10-30"),
    trip("charlotte", "Charlotte · North Carolina mountains · Tampa", "2027-01-12", "2027-01-16"),
    trip("orlando", "Orlando, Florida", "2027-01-16", "2027-01-24"),
    trip("nowhere", "Somewhere nice", "2027-06-01"),
  ];
  const items = [
    flight("lisbon", "SJO", "LIS"),
    item("lisbon", "Belém tower", { scheduledOn: "2026-10-27" }),
    flight("charlotte", "SJO", "CLT"),
    flight("charlotte", "CLT", "TPA"),
    ...["a", "b", "c", "d"].map((n) => item("charlotte", `Stop ${n}`)),
    flight("orlando", "MCO", "SJO"),
  ];
  const stops = [
    { tripId: "orlando", place: "At sea" },
    { tripId: "orlando", place: "Cozumel, Mexico" },
  ];
  const map = buildTravelMap(index, trips, items, stops, TODAY);

  it("files each trip under the countries and regions it touches, earliest first", () => {
    expect(Object.keys(map.countries).sort()).toEqual(["MX", "PT", "US"]);
    expect(map.countries.US).toEqual({ name: "United States of America", tripIds: ["charlotte", "orlando"] });
    expect(map.regions["US-FL"].tripIds).toEqual(["charlotte", "orlando"]);
    expect(map.regions["US-NC"]).toEqual({ name: "North Carolina", tripIds: ["charlotte"] });
    expect(map.trips.orlando.regions.sort()).toEqual(["MX-ROO", "US-FL"]);
  });

  it("leaves home out: the airport most trips leave from is not a visit when the last flight lands there", () => {
    expect(map.countries.CR).toBeUndefined();
  });

  it("tells a trip's state on the reader's day, and the first of its itinerary with how much follows", () => {
    expect(map.trips.lisbon.state).toBe("past");
    expect(map.trips.charlotte.state).toBe("upcoming");
    expect(map.trips.lisbon.highlights).toEqual([
      { title: "Flight SJO → LIS", category: "flight", on: null },
      { title: "Belém tower", category: "activity", on: "2026-10-27" },
    ]);
    expect(map.trips.lisbon.more).toBe(0);
    expect(map.trips.charlotte.highlights).toHaveLength(4);
    expect(map.trips.charlotte.more).toBe(2);
  });

  it("lists what a trip names that is nowhere, and keeps a trip with no place off the map", () => {
    expect(map.unplaced).toEqual([{ tripId: "nowhere", title: "Trip nowhere", text: "Somewhere nice" }]);
    expect(map.trips.nowhere).toBeUndefined();
  });

  it("is empty for no trips", () => {
    expect(buildTravelMap(index, [], [], [], TODAY)).toEqual({ trips: {}, countries: {}, regions: {}, unplaced: [] });
  });
});

describe("areaState with logged visits", () => {
  it("counts a place as visited once a visit is logged there, even if its only trip is still ahead", () => {
    expect(areaState([], 1)).toBe("visited");
    expect(areaState(["upcoming"], 1)).toBe("visited");
    expect(areaState(["upcoming"])).toBe("upcoming");
  });
});
