import type { PlaceSuggestion } from "./place-suggest";
import { foldPlace, visitPlaces, type PlaceIndex } from "./places";

/** A place as the world search names it: a town, an island, a province. */
export type FoundPlace = {
  name: string;
  kind: "city" | "region" | "place";
  state: string | null;
  /** ISO alpha-2. */
  country: string;
  /** A hamlet, a neighbourhood, a farm: found, but not what most people mean by the name. */
  minor: boolean;
};

const SEARCH_URL = "https://photon.komoot.io/api/";
const SKIPPED = new Set(["house", "street", "country"]);
const TOWNS = new Set(["city", "town", "village", "municipality", "administrative", "district"]);
const MINOR = new Set(["village", "hamlet", "neighbourhood", "quarter", "suburb", "locality", "isolated_dwelling", "farm", "house"]);
const LAYERS = ["city", "district", "locality", "state", "other"];

/** Photon's GeoJSON as the places in it; anything else it may send is no places. */
export function readFoundPlaces(body: unknown): FoundPlace[] {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: FoundPlace[] = [];
  for (const feature of features) {
    const p = (feature as { properties?: Record<string, unknown> } | null)?.properties;
    if (!p || typeof p.name !== "string" || typeof p.countrycode !== "string") continue;
    const type = typeof p.type === "string" ? p.type : "";
    if (SKIPPED.has(type)) continue;
    out.push({
      name: p.name,
      kind: type === "state" ? "region" : TOWNS.has(String(p.osm_value)) ? "city" : "place",
      state: typeof p.state === "string" ? p.state : null,
      country: p.countrycode.toUpperCase(),
      minor: MINOR.has(String(p.osm_value)),
    });
  }
  return out;
}

const recent = new Map<string, FoundPlace[]>();
const KEPT = 300;

// Photon is somebody else's free server. One instance asks it this often at
// most, and stops asking for a while once it fails or says no.
const BUDGET = 40;
const WINDOW_MS = 60_000;
const QUIET_MS = 20_000;
const asked = { since: 0, count: 0, quietUntil: 0 };

function mayAsk(now: number): boolean {
  if (now < asked.quietUntil) return false;
  if (now - asked.since >= WINDOW_MS) {
    asked.since = now;
    asked.count = 0;
  }
  if (asked.count >= BUDGET) return false;
  asked.count += 1;
  return true;
}

/**
 * Places anywhere by a half-typed name, from OpenStreetMap through Photon's
 * public search: no key, and nothing sent but the name being typed. It is
 * somebody else's free server, so it gets a short wait and its silence is an
 * empty answer — the app's own names still answer without it.
 */
export async function searchPlaces(query: string): Promise<FoundPlace[]> {
  const key = foldPlace(query);
  if (key.length < 3) return [];
  const kept = recent.get(key);
  if (kept) return kept;
  if (!mayAsk(Date.now())) return [];
  try {
    const params = new URLSearchParams({ q: query.trim(), limit: "10", lang: "en" });
    for (const layer of LAYERS) params.append("layer", layer);
    const response = await fetch(`${SEARCH_URL}?${params}`, { signal: AbortSignal.timeout(2000), headers: { Accept: "application/json" } });
    if (!response.ok) {
      asked.quietUntil = Date.now() + QUIET_MS;
      return [];
    }
    const found = readFoundPlaces(await response.json());
    if (recent.size >= KEPT) recent.delete(recent.keys().next().value as string);
    recent.set(key, found);
    return found;
  } catch {
    asked.quietUntil = Date.now() + QUIET_MS;
    return [];
  }
}

const REGION_WORDS = /\b(province|state|prefecture|region|department|governorate|county|oblast|community|autonomous|of|de)\b/g;

function regionOf(index: PlaceIndex, state: string | null, country: string): string | null {
  if (!state) return null;
  const whole = foldPlace(state);
  for (const key of [whole, foldPlace(whole.replace(REGION_WORDS, " "))]) {
    const match = (index.regions.get(key) ?? []).find((r) => r.country === country);
    if (match?.region) return match.region;
  }
  return null;
}

/**
 * Found places as suggestions the map can keep: each is written with the
 * country's and province's names as the app knows them, and one whose line
 * would not land in its own country is left out rather than offered.
 */
export function foundSuggestions(index: PlaceIndex, found: FoundPlace[]): PlaceSuggestion[] {
  const out: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  for (const place of found) {
    const countryName = index.countryNames.get(place.country);
    if (!countryName) continue;
    const region = regionOf(index, place.kind === "region" ? place.name : place.state, place.country);
    const regionName = region ? index.regionNames.get(region) : undefined;
    if (place.kind === "region" && !regionName) continue;
    const where = regionName ? `${regionName}, ${countryName}` : countryName;
    const text = place.kind === "region" ? where : `${place.name}, ${where}`;
    const detail = place.kind === "region" ? countryName : place.state ? `${place.state}, ${countryName}` : countryName;
    const id = `${foldPlace(place.name)}|${detail}`;
    if (seen.has(id)) continue;
    const landed = visitPlaces(index, text);
    if (landed.length !== 1 || landed[0].country !== place.country) continue;
    seen.add(id);
    out.push({ label: place.name, detail, kind: place.kind, country: place.country, text, ...(place.minor ? {} : { major: true as const }) });
  }
  return out;
}

/**
 * One list from both. A country and an exact name of the app's own lead, then
 * its big cities, then the places of note the world search found, then the
 * app's smaller towns, and the hamlets last: "kyo" is Kyoto before a farm
 * called Kyo, "roma" is Rome before Roman and Romans-sur-Isère.
 */
export function mergeSuggestions(query: string, own: PlaceSuggestion[], found: PlaceSuggestion[], limit = 6): PlaceSuggestion[] {
  const key = foldPlace(query.split(",")[0] ?? "");
  const leads = own.filter((s) => s.kind === "country" || foldPlace(s.label) === key);
  const ranked = [
    ...leads,
    ...own.filter((s) => s.major),
    ...found.filter((s) => s.major),
    ...own,
    ...found,
  ];
  const out: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  for (const s of ranked) {
    const id = `${foldPlace(s.label)}|${s.country}|${s.kind === "country" ? "c" : foldPlace(s.detail ?? "")}`;
    const twin = `${foldPlace(s.label)}|${s.country}|${s.text}`;
    if (seen.has(id) || seen.has(twin)) continue;
    seen.add(id);
    seen.add(twin);
    out.push(s);
    if (out.length === limit) break;
  }
  return out;
}

/** For the tests: the budget and the kept answers start over. */
export function resetPlaceSearch(): void {
  recent.clear();
  asked.since = 0;
  asked.count = 0;
  asked.quietUntil = 0;
}
