import type { Gazetteer } from "./data/gazetteer";

/** Where a piece of a trip's text is: a country, and its state or province when the text says. */
export type PlaceRef = { country: string; region: string | null };

type Candidate = PlaceRef & { weight: number };

export type PlaceIndex = {
  countries: Map<string, string>;
  countryNames: Map<string, string>;
  countryWeight: Map<string, number>;
  regions: Map<string, Candidate[]>;
  regionNames: Map<string, string>;
  cities: Map<string, Candidate[]>;
  airports: Record<string, string>;
};

/** Lower case, no accents, no punctuation: "Roatán" and "roatan" are one place. */
export function foldPlace(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Names people write that no dataset lists as a country's own.
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US",
  us: "US",
  "united states": "US",
  "estados unidos": "US",
  eeuu: "US",
  uk: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  inglaterra: "GB",
  "reino unido": "GB",
  uae: "AE",
  holland: "NL",
  holanda: "NL",
};

// Words that are a region somewhere and a direction everywhere else.
const LOOSE_WORDS = new Set([
  "centre", "central", "north", "south", "east", "west", "northern", "southern", "eastern", "western",
  "port", "island", "islands", "coast", "capital", "beach", "resort", "airport", "city", "lake",
]);

const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function buildPlaceIndex(gazetteer: Gazetteer, cityNamesOfAirports: Iterable<readonly [code: string, city: string]> = []): PlaceIndex {
  const countries = new Map<string, string>();
  const countryNames = new Map<string, string>();
  const spanish = new Intl.DisplayNames("es", { type: "region" });
  for (const [cc, name, others] of gazetteer.countries) {
    countryNames.set(cc, name);
    for (const n of [name, ...others, spanish.of(cc) ?? ""]) {
      const key = foldPlace(n);
      if (key && !countries.has(key)) countries.set(key, cc);
    }
  }
  for (const [alias, cc] of Object.entries(COUNTRY_ALIASES)) countries.set(alias, cc);

  const regionWeight = new Map<string, number>();
  const countryWeight = new Map<string, number>();
  const cities = new Map<string, Candidate[]>();
  for (const [name, country, region, thousands, other] of gazetteer.cities) {
    if (region) regionWeight.set(region, (regionWeight.get(region) ?? 0) + thousands);
    countryWeight.set(country, (countryWeight.get(country) ?? 0) + thousands);
    const candidate = { country, region: region || null, weight: thousands };
    const key = foldPlace(name);
    push(cities, key, candidate);
    if (other && foldPlace(other) !== key) push(cities, foldPlace(other), candidate);
  }
  // An airport's city, for the places too small for the cities list (an island's one town).
  for (const [code, city] of cityNamesOfAirports) {
    const at = gazetteer.airports[code];
    const key = foldPlace(city);
    if (!at || !key || cities.has(key)) continue;
    push(cities, key, { country: at.slice(0, 2), region: at.length > 2 ? at : null, weight: 0 });
  }

  const regions = new Map<string, Candidate[]>();
  const regionNames = new Map<string, string>();
  for (const [code, name, others] of gazetteer.regions) {
    regionNames.set(code, name);
    const candidate = { country: code.slice(0, 2), region: code, weight: regionWeight.get(code) ?? 0 };
    for (const key of new Set([name, ...others].map(foldPlace))) push(regions, key, candidate);
  }
  return { countries, countryNames, countryWeight, regions, regionNames, cities, airports: gazetteer.airports };
}

function airportPlace(index: PlaceIndex, code: string): PlaceRef | null {
  const at = index.airports[code];
  if (!at) return null;
  return { country: at.slice(0, 2), region: at.length > 2 ? at : null };
}

const NONE: ReadonlySet<string> = new Set();

const best = (candidates: Candidate[], near: ReadonlySet<string>): PlaceRef | null => {
  let top: Candidate | null = null;
  let score = -1;
  for (const c of candidates) {
    // A country the trip is already known to touch outranks the larger namesake abroad.
    const s = c.weight + (near.has(c.country) ? 1e7 : 0);
    if (s > score) [top, score] = [c, s];
  }
  return top && { country: top.country, region: top.region };
};

/**
 * One place as a person wrote it — "Orlando (Port Canaveral), Florida",
 * "Cozumel, Mexico", "North Carolina mountains", "CLT" — as a country and,
 * where the text reaches that far, its region. Null when nothing in it is a
 * place the gazetteer knows, which is an answer too: the map says so rather
 * than guess.
 */
export function resolvePlace(
  index: PlaceIndex,
  raw: string,
  near: ReadonlySet<string> = new Set(),
  keep: ReadonlySet<string> | "all" = NONE
): PlaceRef | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^[A-Z]{3}$/.test(text)) {
    const airport = airportPlace(index, text);
    if (airport) return airport;
  }
  // "Tampa (TPA)": the code is the most exact thing in the text.
  for (const [, inner] of text.matchAll(/\(([A-Z]{3})\)/g)) {
    const airport = airportPlace(index, inner);
    if (airport) return airport;
  }

  const parts = text.replace(/\([^)]*\)/g, " ").split(",").map(foldPlace).filter(Boolean);
  if (parts.length === 0) return null;
  const [head, ...qualifiers] = parts;

  const inCountries = new Set<string>();
  const inRegions: Candidate[] = [];
  for (const q of qualifiers) {
    const cc = index.countries.get(q);
    if (cc) inCountries.add(cc);
    inRegions.push(...(index.regions.get(q) ?? []));
  }
  const regionCodes = new Set(inRegions.map((r) => r.region));
  const allowed = (c: Candidate): boolean =>
    qualifiers.length === 0 || (c.region !== null && regionCodes.has(c.region)) || inCountries.has(c.country);
  const pick = (candidates: Candidate[]): PlaceRef | null => best(candidates.filter(allowed), near);

  const headCountry = index.countries.get(head);
  // "Japan, Asia": a country, and what follows names nothing the map knows.
  if (headCountry && (qualifiers.length === 0 || (inCountries.size === 0 && inRegions.length === 0))) {
    return { country: headCountry, region: null };
  }

  const named = pick([...(index.regions.get(head) ?? []), ...(index.cities.get(head) ?? [])]);
  if (named) return named;

  // A place inside a longer phrase: "North Carolina mountains", "Perfect Day at CocoCay Bahamas".
  const words = head.split(" ");
  for (let size = Math.min(3, words.length); size >= 1; size--) {
    for (let from = 0; from + size <= words.length; from++) {
      if (size === words.length) continue;
      const phrase = words.slice(from, from + size).join(" ");
      if (size === 1 && (phrase.length < 5 || LOOSE_WORDS.has(phrase))) continue;
      const cc = index.countries.get(phrase);
      if (cc && (qualifiers.length === 0 || inCountries.has(cc))) return { country: cc, region: null };
      const region = pick(index.regions.get(phrase) ?? []);
      if (region) return region;
    }
  }

  // Nothing in the name itself: what follows the comma is still where it is.
  const [country] = inCountries;
  if (!country) return best(inRegions, near);
  // "Monteverde, Puntarenas, Costa Rica", "Helen, Georgia, USA": the province is
  // named even when the town is unknown. A qualifier that is the country's own
  // name is not also its namesake state ("Cozumel, Mexico").
  const inside = qualifiers.flatMap((q) =>
    (index.regions.get(q) ?? []).filter((r) => inCountries.has(r.country) && index.countries.get(q) !== r.country)
  );
  const province = best(inside, near);
  if (province) return province;
  // "Helen, Georgia": one word that is a country and, by its own name, another
  // country's state. The trip's other places settle it; without them, the one
  // more people live in.
  if (inCountries.size === 1 && !near.has(country) && keep !== "all" && !keep.has(country)) {
    const [namesake] = qualifiers
      .filter((q) => index.countries.get(q) === country)
      .flatMap((q) => (index.regions.get(q) ?? []).filter((r) => foldPlace(index.regionNames.get(r.region ?? "") ?? "") === q))
      .filter((r) => r.country !== country)
      .sort((x, y) => Number(near.has(y.country)) - Number(near.has(x.country)) || y.weight - x.weight);
    if (namesake && (near.has(namesake.country) || namesake.weight > (index.countryWeight.get(country) ?? 0))) {
      return { country: namesake.country, region: namesake.region };
    }
  }
  return { country, region: null };
}

/** A destination line as its places: "Reykjavik - Rovaniemi · Alpe d'Huez" is three. */
export function splitPlaces(text: string): string[] {
  return text
    .split(/\s*[·|/→;]\s*|\s+[-–—]\s+|\s*->\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export type TripPlaceSource = {
  destination: string | null;
  /** The trip's legs in the order they are travelled. */
  legs: Array<{ from: string | null; to: string | null }>;
  stops: string[];
};

const NOWHERE = /^(at sea|en el mar|day at sea|sea day|cruising)$/i;

/** Where a trip sets out from: every leg end first seen as a departure. */
export function tripOrigins(legs: TripPlaceSource["legs"]): Set<string> {
  const origins = new Set<string>();
  const seen = new Set<string>();
  for (const leg of legs) {
    const from = foldPlace(leg.from ?? "");
    const to = foldPlace(leg.to ?? "");
    if (from && !seen.has(from)) origins.add(from);
    if (from) seen.add(from);
    if (to) seen.add(to);
  }
  return origins;
}

/**
 * The places a trip goes: its destination line, the stops of its cruises and
 * where its flights land. Where it sets out from is not a visit — nor is
 * `home`, the airport most of the traveller's trips leave from, which is also
 * where the last flight lands.
 *
 * `unplaced` is what the destination or a stop names that could not be found;
 * a leg's free text ("Ski resort") is left out of it, since nobody meant it as
 * an address.
 */
export function tripPlaces(
  index: PlaceIndex,
  trip: TripPlaceSource,
  home: string | null = null
): { places: PlaceRef[]; unplaced: string[] } {
  const origins = tripOrigins(trip.legs);
  const named = [...splitPlaces(trip.destination ?? ""), ...trip.stops].filter((text) => !NOWHERE.test(text.trim()));
  const landed = trip.legs
    .flatMap((leg) => [leg.from, leg.to])
    .filter((end): end is string => {
      const key = foldPlace(end ?? "");
      return key !== "" && !origins.has(key) && key !== home;
    });

  // Two passes: what is certain first, so "San José" lands in the country the flights do.
  // A country the trip names anywhere is not guessed away to a namesake state.
  const near = new Set<string>();
  const touched = new Set<string>();
  for (const text of [...named, ...landed]) {
    const place = resolvePlace(index, text, undefined, "all");
    if (!place) continue;
    touched.add(place.country);
    if (/^[A-Z]{3}$/.test(text.trim()) || text.includes(",")) near.add(place.country);
  }

  const places = new Map<string, PlaceRef>();
  const unplaced: string[] = [];
  const add = (text: string, report: boolean): void => {
    const place = resolvePlace(index, text, near, touched);
    if (place) places.set(place.region ?? place.country, place);
    else if (report && !unplaced.includes(text)) unplaced.push(text);
  };
  for (const text of named) add(text, true);
  for (const text of landed) add(text, false);
  return { places: [...places.values()], unplaced };
}

/** The airport most trips leave from, when more than one does: the traveller's own. */
export function homeOrigin(trips: Array<TripPlaceSource["legs"]>): string | null {
  const counts = new Map<string, number>();
  for (const legs of trips) for (const origin of tripOrigins(legs)) counts.set(origin, (counts.get(origin) ?? 0) + 1);
  let home: string | null = null;
  let most = trips.filter((legs) => legs.length > 0).length > 1 ? 1 : 0;
  for (const [origin, count] of counts) if (count > most) [home, most] = [origin, count];
  return home;
}

/**
 * Where a logged visit was: "Tokyo, Japan" is one place, "Peru · Bolivia" two.
 * Empty when nothing in the text is a place the gazetteer knows.
 */
export function visitPlaces(index: PlaceIndex, text: string): PlaceRef[] {
  const places = new Map<string, PlaceRef>();
  for (const part of splitPlaces(text)) {
    const place = resolvePlace(index, part);
    if (place) places.set(place.region ?? place.country, place);
  }
  return [...places.values()];
}
