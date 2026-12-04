import { describe, expect, it } from "vitest";

import { AIRPORTS } from "./data/airports";
import { GAZETTEER } from "./data/gazetteer";
import { buildSuggestIndex, suggestPlaces } from "./place-suggest";
import { buildPlaceIndex, resolvePlace } from "./places";

const index = buildSuggestIndex(GAZETTEER);
const places = buildPlaceIndex(GAZETTEER, AIRPORTS.map(([code, , city]) => [code, city] as const));

describe("suggestPlaces", () => {
  it("offers nothing until there is something to go on", () => {
    expect(suggestPlaces(index, "")).toEqual([]);
    expect(suggestPlaces(index, "j")).toEqual([]);
  });

  it("leads with the country, by the name people use and in Spanish too", () => {
    expect(suggestPlaces(index, "jap")[0]).toMatchObject({ label: "Japan", kind: "country", country: "JP" });
    expect(suggestPlaces(index, "chin")[0]).toMatchObject({ label: "China", country: "CN" });
    expect(suggestPlaces(index, "Japó")[0]).toMatchObject({ kind: "country", country: "JP" });
  });

  it("puts the big city before its namesakes, and says where each one is", () => {
    const [first] = suggestPlaces(index, "paris").filter((s) => s.kind === "city");
    expect(first).toMatchObject({ label: "Paris", country: "FR" });
    expect(first.detail).toContain("France");
  });

  it("keeps looking for the name while its country is being typed after the comma", () => {
    expect(suggestPlaces(index, "Kyoto, Jap").some((s) => s.country === "JP")).toBe(true);
  });

  it("saves a line the map reads back to the very place that was picked", () => {
    for (const query of ["kyoto", "paris", "flor", "lisb", "san jos", "tokyo", "cartag", "bava", "miami", "reyk"]) {
      for (const suggestion of suggestPlaces(index, query)) {
        const found = resolvePlace(places, suggestion.text);
        expect(found?.country, `${query} → ${suggestion.text}`).toBe(suggestion.country);
      }
    }
  });
});
