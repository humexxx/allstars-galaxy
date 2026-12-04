import type { Gazetteer } from "./data/gazetteer";
import { foldPlace } from "./places";

export type PlaceSuggestion = {
  /** What the row reads: the name as it matched ("Kyoto", "Japón"). */
  label: string;
  /** Where that is, for the names that need saying: "Kyōto Prefecture, Japan". */
  detail: string | null;
  kind: "country" | "region" | "city" | "place";
  country: string;
  /** A big city or a place of note, listed before the hamlets that share its start. */
  major?: true;
  /** What is saved when it is picked: a line the map's resolver reads back to this very place. */
  text: string;
};

type Entry = PlaceSuggestion & { key: string };

export type SuggestIndex = { countries: Entry[]; regions: Entry[]; cities: Entry[] };

/** Every name somebody might start typing, each carrying the line that resolves to it. */
export function buildSuggestIndex(gazetteer: Gazetteer): SuggestIndex {
  const countryName = new Map<string, string>();
  const spanish = new Intl.DisplayNames("es", { type: "region" });
  const countries: Entry[] = [];
  for (const [cc, name, others] of gazetteer.countries) {
    countryName.set(cc, name);
    const seen = new Set<string>();
    // The short name people use first: "China" before "People's Republic of China".
    const english = [name, ...others].filter((n) => /^[\x20-\x7e]+$/.test(n)).sort((a, b) => a.length - b.length);
    for (const label of [...english, name, ...others, spanish.of(cc) ?? ""]) {
      const key = foldPlace(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      countries.push({ key, label, detail: null, kind: "country", country: cc, text: label });
    }
  }

  const regionName = new Map<string, string>();
  const regions: Entry[] = [];
  for (const [code, name] of gazetteer.regions) {
    regionName.set(code, name);
    const country = code.slice(0, 2);
    const inCountry = countryName.get(country) ?? country;
    regions.push({ key: foldPlace(name), label: name, detail: inCountry, kind: "region", country, text: `${name}, ${inCountry}` });
  }

  const cities: Entry[] = [];
  for (const [name, country, region, thousands, other] of gazetteer.cities) {
    const inCountry = countryName.get(country) ?? country;
    const inRegion = region ? regionName.get(region) : undefined;
    const detail = inRegion ? `${inRegion}, ${inCountry}` : inCountry;
    const entry = { detail, kind: "city" as const, country, text: `${name}, ${detail}`, ...(thousands >= 100 ? { major: true as const } : {}) };
    cities.push({ ...entry, key: foldPlace(name), label: name });
    if (other && foldPlace(other) !== foldPlace(name)) cities.push({ ...entry, key: foldPlace(other), label: other });
  }
  return { countries, regions, cities };
}

/**
 * The places a half-typed name could be, likeliest first: a country before a
 * city of the same start, the big city before its small namesake (the list is
 * already largest first), a few regions after them. An exact name leads.
 */
export function suggestPlaces(index: SuggestIndex, query: string, limit = 6): PlaceSuggestion[] {
  // Only what is being typed: "Paris, Fr" is still looking for a Paris.
  const key = foldPlace(query.split(",")[0] ?? "");
  if (key.length < 2) return [];

  const take = (entries: Entry[], most: number, unique: (e: Entry) => string): Entry[] => {
    const out: Entry[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      if (!entry.key.startsWith(key) || seen.has(unique(entry))) continue;
      seen.add(unique(entry));
      out.push(entry);
      if (out.length === most) break;
    }
    return out;
  };

  const countries = take(index.countries, 2, (e) => e.country);
  const regions = take(index.regions, 2, (e) => e.text);
  const cities = take(index.cities, limit, (e) => e.text);
  const ranked = [...countries, ...cities.slice(0, Math.max(1, limit - countries.length - regions.length)), ...regions];
  const exact = ranked.filter((e) => e.key === key);
  return [...exact, ...ranked.filter((e) => e.key !== key)]
    .slice(0, limit)
    .map(({ key: _key, ...suggestion }) => suggestion);
}
