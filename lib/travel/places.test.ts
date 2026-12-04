import { describe, expect, it } from "vitest";

import { AIRPORTS } from "./data/airports";
import { GAZETTEER } from "./data/gazetteer";
import { buildPlaceIndex, homeOrigin, resolvePlace, splitPlaces, tripOrigins, tripPlaces } from "./places";

const index = buildPlaceIndex(GAZETTEER, AIRPORTS.map(([code, , city]) => [code, city] as const));
const at = (text: string, near: string[] = []): string | null => {
  const place = resolvePlace(index, text, new Set(near));
  return place && (place.region ?? place.country);
};

describe("resolvePlace", () => {
  it("reads a city with what follows its comma, a state or a country", () => {
    expect(at("Lisbon, Portugal")).toBe("PT-11");
    expect(at("Orlando, Florida")).toBe("US-FL");
    expect(at("Orlando (Port Canaveral), Florida")).toBe("US-FL");
    expect(at("Cozumel, Mexico")).toBe("MX-ROO");
    expect(at("Roatán, Honduras")).toBe("HN");
    expect(at("Atlanta, Georgia")).toBe("US-GA");
    expect(at("Tbilisi, Georgia")).toMatch(/^GE/);
  });

  it("keeps a country whose comma is followed by something the map does not know", () => {
    expect(at("Japan, Asia")).toBe("JP");
    expect(at("Peru, South America")).toBe("PE");
  });

  it("takes the larger of two namesakes, and the one in a country the trip touches over it", () => {
    expect(at("Charlotte")).toBe("US-NC");
    expect(at("San José")).toBe("US-CA");
    expect(at("San José", ["CR"])).toBe("CR-SJ");
  });

  it("reads a word that is a country and another country's state by where the trip is, then by size", () => {
    expect(at("Helen, Georgia")).toBe("US-GA");
    expect(at("Helen, Georgia", ["GE"])).toBe("GE");
    expect(at("Somewhere unknown, Costa Rica")).toBe("CR");
    expect(at("Helen, Georgia, USA")).toBe("US-GA");
    expect(at("Sighnaghi, Kakheti, Georgia")).toBe("GE-KA");
    expect(at("Hienghene, New Caledonia")).toBe("NC");
    const trip = { destination: "Georgia", legs: [{ from: "Atlanta", to: "Tbilisi" }], stops: ["Ushguli, Georgia"] };
    expect(tripPlaces(index, trip as never).places.map((p) => p.region ?? p.country)).not.toContain("US-GA");
  });

  it("knows an airport's code, alone or in brackets", () => {
    expect(at("CLT")).toBe("US-NC");
    expect(at("Tampa (TPA)")).toBe("US-FL");
    expect(at("RVN")).toBe("FI-10");
  });

  it("finds a region or a country inside a longer phrase, and falls back on the country named", () => {
    expect(at("North Carolina mountains")).toBe("US-NC");
    expect(at("Perfect Day at CocoCay, Bahamas")).toBe("BS");
    expect(at("Puerto Costa Maya, Mexico")).toBe("MX");
  });

  it("reads a country in English or Spanish, and common short names", () => {
    expect(at("Iceland")).toBe("IS");
    expect(at("Islandia")).toBe("IS");
    expect(at("Estados Unidos")).toBe("US");
    expect(at("UK")).toBe("GB");
  });

  it("answers nothing for what is not a place", () => {
    expect(at("Ski resort")).toBeNull();
    expect(at("At sea")).toBeNull();
    expect(at("")).toBeNull();
  });
});

describe("tripPlaces", () => {
  it("splits a destination line into its places", () => {
    expect(splitPlaces("Reykjavik - Rovaniemi - Alpe d'Huez")).toEqual(["Reykjavik", "Rovaniemi", "Alpe d'Huez"]);
    expect(splitPlaces("Charlotte · North Carolina mountains · Tampa")).toHaveLength(3);
  });

  it("counts where the flights land and not where they set out from, nor home", () => {
    const legs = [
      { from: "SJO", to: "KEF" },
      { from: "MEX", to: "KEF" },
      { from: "KEF", to: "RVN" },
      { from: "RVN", to: "GVA" },
      { from: "GVA", to: "SJO" },
      { from: "GVA", to: "MEX" },
    ];
    expect([...tripOrigins(legs)]).toEqual(["sjo", "mex"]);
    const { places, unplaced } = tripPlaces(index, { destination: "Reykjavik - Rovaniemi - Alpe d'Huez", legs, stops: [] }, "sjo");
    expect([...new Set(places.map((p) => p.country))].sort()).toEqual(["CH", "FI", "IS"]);
    expect(unplaced).toEqual(["Alpe d'Huez"]);
  });

  it("places a cruise's ports and leaves the days at sea out", () => {
    const { places, unplaced } = tripPlaces(index, {
      destination: "Orlando, Florida",
      legs: [{ from: "MCO", to: "SJO" }],
      stops: ["At sea", "Cozumel, Mexico", "Puerto Costa Maya, Mexico", "Perfect Day at CocoCay, Bahamas", "Roatán, Honduras"],
    }, "sjo");
    expect(places.map((p) => p.region ?? p.country).sort()).toEqual(["BS", "HN", "MX", "MX-ROO", "US-FL"]);
    expect(unplaced).toEqual([]);
  });

  it("calls home the airport most trips leave from", () => {
    expect(homeOrigin([[{ from: "SJO", to: "LIS" }], [{ from: "SJO", to: "CLT" }], [{ from: "MIA", to: "KEF" }]])).toBe("sjo");
    expect(homeOrigin([])).toBeNull();
  });
});
