import { afterEach, describe, expect, it, vi } from "vitest";

import type { Gazetteer } from "./data/gazetteer";
import { foundSuggestions, mergeSuggestions, readFoundPlaces, resetPlaceSearch, searchPlaces } from "./place-search";
import { buildPlaceIndex, visitPlaces } from "./places";

const GAZETTEER: Gazetteer = {
  countries: [
    ["CR", "Costa Rica", []],
    ["IT", "Italy", ["Italia"]],
    ["MX", "Mexico", ["México"]],
  ],
  regions: [
    ["CR-P", "Puntarenas", ["Provincia de Puntarenas"]],
    ["IT-62", "Lazio", []],
    ["MX-MEX", "México", ["Mexico"]],
    ["MX-ROO", "Quintana Roo", []],
  ],
  cities: [["Rome", "IT", "IT-62", 2800]],
  airports: {},
};
const index = buildPlaceIndex(GAZETTEER);

const feature = (properties: Record<string, unknown>): unknown => ({ type: "Feature", properties });

describe("readFoundPlaces", () => {
  it("keeps towns, islands and provinces, and drops houses, streets and countries", () => {
    const found = readFoundPlaces({
      features: [
        feature({ name: "Monteverde", type: "city", osm_value: "village", state: "Puntarenas Province", countrycode: "CR" }),
        feature({ name: "Cozumel", type: "other", osm_value: "island", state: "Quintana Roo", countrycode: "mx" }),
        feature({ name: "Lazio", type: "state", osm_value: "state", countrycode: "IT" }),
        feature({ name: "Italy", type: "country", countrycode: "IT" }),
        feature({ name: "Villa Roma", type: "house", countrycode: "IT" }),
        feature({ type: "city", countrycode: "IT" }),
      ],
    });
    expect(found).toEqual([
      { name: "Monteverde", kind: "city", state: "Puntarenas Province", country: "CR", minor: true },
      { name: "Cozumel", kind: "place", state: "Quintana Roo", country: "MX", minor: false },
      { name: "Lazio", kind: "region", state: null, country: "IT", minor: false },
    ]);
  });

  it("answers nothing for a body that is not a list of features", () => {
    expect(readFoundPlaces(null)).toEqual([]);
    expect(readFoundPlaces({ message: "busy" })).toEqual([]);
  });
});

describe("foundSuggestions", () => {
  it("writes a town the app does not know so that it lands in its province", () => {
    const [monteverde] = foundSuggestions(index, [
      { name: "Monteverde", kind: "city", state: "Puntarenas Province", country: "CR", minor: false },
    ]);
    expect(monteverde).toMatchObject({
      label: "Monteverde",
      detail: "Puntarenas Province, Costa Rica",
      text: "Monteverde, Puntarenas, Costa Rica",
    });
    expect(visitPlaces(index, monteverde.text)).toEqual([{ country: "CR", region: "CR-P" }]);
  });

  it("keeps the country when the province is not one the app knows", () => {
    const [place] = foundSuggestions(index, [{ name: "Tortuguero", kind: "city", state: "Limón Province", country: "CR", minor: false }]);
    expect(place.text).toBe("Tortuguero, Costa Rica");
    expect(visitPlaces(index, place.text)).toEqual([{ country: "CR", region: null }]);
  });

  it("leaves out a country the map has no name for, and the same place twice", () => {
    const found = foundSuggestions(index, [
      { name: "Monteverde", kind: "city", state: "Puntarenas Province", country: "CR", minor: false },
      { name: "Monteverde", kind: "place", state: "Puntarenas Province", country: "CR", minor: false },
      { name: "Atlantis", kind: "city", state: null, country: "ZZ", minor: false },
    ]);
    expect(found.map((s) => s.label)).toEqual(["Monteverde"]);
  });

  it("offers a province by the app's own name for it", () => {
    const [lazio] = foundSuggestions(index, [{ name: "Lazio", kind: "region", state: null, country: "IT", minor: false }]);
    expect(lazio).toMatchObject({ kind: "region", text: "Lazio, Italy", detail: "Italy" });
  });
});

describe("a place the app does not know, written with its province", () => {
  it("does not take a country's name for its namesake state", () => {
    expect(visitPlaces(index, "Cozumel, Mexico")).toEqual([{ country: "MX", region: null }]);
    expect(visitPlaces(index, "Cozumel, Quintana Roo, Mexico")).toEqual([{ country: "MX", region: "MX-ROO" }]);
  });
});

describe("mergeSuggestions", () => {
  const city = (label: string, country: string, detail: string, major = false) => ({
    label,
    detail,
    kind: "city" as const,
    country,
    text: `${label}, ${detail}`,
    ...(major ? { major: true as const } : {}),
  });
  const own = [
    { label: "Romania", detail: null, kind: "country" as const, country: "RO", text: "Romania" },
    city("Roman", "RO", "Neamț, Romania"),
    city("Romford", "GB", "England, United Kingdom", true),
  ];
  const found = [
    city("Roma", "US", "Texas, United States of America"),
    city("Rome", "IT", "Lazio, Italy", true),
    city("Romford", "GB", "England, United Kingdom", true),
  ];

  it("leads with the country, then the big and the notable, then the small, each once", () => {
    expect(mergeSuggestions("rom", own, found).map((s) => s.label)).toEqual(["Romania", "Romford", "Rome", "Roman", "Roma"]);
  });

  it("puts the exact name first and keeps namesakes of one country apart", () => {
    const fortunas = [city("La Fortuna", "CR", "Alajuela Province, Costa Rica", true), city("La Fortuna", "CR", "Guanacaste, Costa Rica")];
    expect(mergeSuggestions("la fortuna", [], fortunas)).toHaveLength(2);
    expect(mergeSuggestions("roman", own, found).map((s) => s.label).slice(0, 2)).toEqual(["Romania", "Roman"]);
  });

  it("is the app's own list when the search answers nothing", () => {
    expect(mergeSuggestions("rom", own, []).map((s) => s.label)).toEqual(["Romania", "Romford", "Roman"]);
  });

  it("stops at the limit", () => {
    expect(mergeSuggestions("rom", own, found, 2)).toHaveLength(2);
  });
});

describe("searchPlaces", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetPlaceSearch();
  });

  it("asks once for a name, and stops asking once the minute's budget is spent", async () => {
    const fetched = vi.fn(async () => new Response(JSON.stringify({ features: [] })));
    vi.stubGlobal("fetch", fetched);
    await searchPlaces("Monteverde");
    await searchPlaces("monteverde");
    expect(fetched).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) await searchPlaces(`place number ${i}`);
    expect(fetched).toHaveBeenCalledTimes(40);
  });

  it("leaves the server alone for a while after it fails", async () => {
    const fetched = vi.fn(async () => new Response("slow down", { status: 429 }));
    vi.stubGlobal("fetch", fetched);
    expect(await searchPlaces("Monteverde")).toEqual([]);
    expect(await searchPlaces("Cozumel")).toEqual([]);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
