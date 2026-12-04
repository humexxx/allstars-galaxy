/**
 * Regenerate the Travel Planner map's data:
 *
 *   public/geo/world.json            countries, TopoJSON (id = ISO alpha-2)
 *   public/geo/admin1/<CC>.json      a country's states / provinces, TopoJSON
 *   lib/travel/data/gazetteer.ts     names -> country and region, server only
 *
 *   node scripts/build-geo.mjs
 *
 * Sources: Natural Earth (public domain) for the shapes and their names,
 * GeoNames cities5000 (CC BY 4.0) for the cities, mwgg/Airports (MIT) for the
 * airports. A city or an airport gets its region from the shape its
 * coordinates fall in, so the three sources never have to agree on a name.
 * Needs `unzip` and network; mapshaper is fetched through npx.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const SOURCES = {
  countries: `${NE}/ne_50m_admin_0_countries.geojson`,
  regions: `${NE}/ne_10m_admin_1_states_provinces.geojson`,
  cities: "https://download.geonames.org/export/dump/cities5000.zip",
  airports: "https://raw.githubusercontent.com/mwgg/Airports/master/airports.json",
};

const work = mkdtempSync(join(tmpdir(), "geo-"));
const get = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
};
const mapshaper = (...args) => execFileSync("npx", ["-y", "mapshaper@0.6", ...args], { stdio: ["ignore", "ignore", "inherit"] });
const uniq = (values) => [...new Set(values.map((v) => (v ?? "").trim()).filter(Boolean))];

// ---- countries -------------------------------------------------------------

const admin0 = JSON.parse(await get(SOURCES.countries));
const ccOfA3 = new Map();
const countries = [];
// A code is its largest holder's: Australia's, not the Ashmore and Cartier Islands'.
admin0.features.sort((a, b) => (b.properties.POP_EST ?? 0) - (a.properties.POP_EST ?? 0));
const held = new Set();
for (const f of admin0.features) {
  const p = f.properties;
  const cc = /^[A-Z]{2}$/.test(p.ISO_A2_EH) && !held.has(p.ISO_A2_EH) ? p.ISO_A2_EH : null;
  if (cc) held.add(cc);
  if (/^[A-Z]{2}$/.test(p.ISO_A2_EH)) ccOfA3.set(p.ADM0_A3, p.ISO_A2_EH);
  // A territory without a code of its own is drawn, and is nobody's visit.
  f.properties = { id: cc ?? `X-${p.ADM0_A3}`, name: p.NAME_EN || p.NAME };
  if (cc) {
    countries.push([cc, p.NAME_EN || p.NAME, uniq([p.NAME, p.NAME_LONG, p.ADMIN, p.FORMAL_EN, p.NAME_ES, p.ABBREV?.replace(/\./g, "")]).filter((n) => n !== (p.NAME_EN || p.NAME))]);
  }
}

// ---- regions ---------------------------------------------------------------

const admin1 = JSON.parse(await get(SOURCES.regions));
const taken = new Set();
const regions = [];
const shapes = new Map(); // cc -> [{ code, bbox, polygons, at }]
for (const f of admin1.features) {
  const p = f.properties;
  const cc = /^[A-Z]{2}$/.test(p.iso_a2) ? p.iso_a2 : ccOfA3.get(p.adm0_a3);
  if (!cc || !f.geometry || !p.name) {
    f.properties = { id: "", cc: "" };
    continue;
  }
  let code = /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(p.iso_3166_2) && p.iso_3166_2.startsWith(cc) ? p.iso_3166_2 : "";
  for (let n = 1; !code || taken.has(code); n++) code = `${cc}-X${n}`;
  taken.add(code);
  const name = p.name_en || p.name;
  regions.push([code, name, uniq([p.name, p.name_es, ...(p.name_alt ?? "").split("|"), p.gn_name]).filter((n) => n !== name)]);
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const poly of polygons) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  if (!shapes.has(cc)) shapes.set(cc, []);
  shapes.get(cc).push({ code, bbox: [w, s, e, n], polygons, at: [p.longitude ?? (w + e) / 2, p.latitude ?? (s + n) / 2] });
  f.properties = { id: code, name, cc };
}
admin1.features = admin1.features.filter((f) => f.properties.id);

const inRing = (ring, x, y) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** The region a point falls in; the nearest one of its country for a point just off the coast. */
const regionAt = (cc, lon, lat) => {
  const list = shapes.get(cc);
  if (!list) return "";
  for (const r of list) {
    if (lon < r.bbox[0] || lon > r.bbox[2] || lat < r.bbox[1] || lat > r.bbox[3]) continue;
    if (r.polygons.some((poly) => inRing(poly[0], lon, lat) && !poly.slice(1).some((hole) => inRing(hole, lon, lat)))) return r.code;
  }
  let best = "";
  let distance = Infinity;
  for (const r of list) {
    const d = Math.hypot((r.at[0] - lon) * Math.cos((lat * Math.PI) / 180), r.at[1] - lat);
    if (d < distance) [best, distance] = [r.code, d];
  }
  return distance < 3 ? best : "";
};

// ---- cities and airports ---------------------------------------------------

writeFileSync(join(work, "cities.zip"), await get(SOURCES.cities));
const cityRows = execFileSync("unzip", ["-p", join(work, "cities.zip"), "cities5000.txt"], { maxBuffer: 1 << 28 }).toString("utf8");
const cities = [];
for (const line of cityRows.split("\n")) {
  const c = line.split("\t");
  if (c.length < 15 || !/^[A-Z]{2}$/.test(c[8])) continue;
  const names = uniq([c[2], c[1]]);
  cities.push([names[0], c[8], regionAt(c[8], +c[5], +c[4]), Math.round(+c[14] / 1000), ...(names[1] ? [names[1]] : [])]);
}
cities.sort((a, b) => b[3] - a[3]);

const airports = {};
for (const a of Object.values(JSON.parse(await get(SOURCES.airports)))) {
  if (!/^[A-Z]{3}$/.test(a.iata ?? "") || !/^[A-Z]{2}$/.test(a.country ?? "")) continue;
  airports[a.iata] ??= regionAt(a.country, a.lon, a.lat) || a.country;
}

// One string handed to JSON.parse: the compiler reads a literal, not 80,000 tuples to infer.
writeFileSync(
  "lib/travel/data/gazetteer.ts",
  [
    "/**",
    " * Names of countries, regions, cities and airports, for placing a trip on the map.",
    " *",
    " * GENERATED — do not edit. Sources: Natural Earth (public domain), GeoNames",
    " * cities5000 (CC BY 4.0), mwgg/Airports (MIT). Regenerate with",
    " * `node scripts/build-geo.mjs`.",
    " */",
    "export type Gazetteer = {",
    "  /** [ISO alpha-2, name, other names] */",
    "  countries: [string, string, string[]][];",
    "  /** [ISO 3166-2 code, name, other names] */",
    "  regions: [string, string, string[]][];",
    "  /** [name, country, region code or \"\", population in thousands, other name?], largest first */",
    "  cities: [string, string, string, number, string?][];",
    "  /** IATA code to its region's code, or its country's where no region is known. */",
    "  airports: Record<string, string>;",
    "};",
    "",
    `export const GAZETTEER = JSON.parse(${JSON.stringify(JSON.stringify({ countries, regions, cities, airports }))}) as Gazetteer;`,
    "",
  ].join("\n")
);

// ---- shapes ----------------------------------------------------------------

rmSync("public/geo", { recursive: true, force: true });
mkdirSync("public/geo/admin1", { recursive: true });

const withRegions = new Set([...shapes].filter(([, list]) => list.length > 1).map(([cc]) => cc));
for (const f of admin0.features) if (withRegions.has(f.properties.id)) f.properties.regions = 1;
writeFileSync(join(work, "countries.json"), JSON.stringify(admin0));
mapshaper(join(work, "countries.json"), "-simplify", "35%", "keep-shapes", "-o", "public/geo/world.json", "format=topojson", "quantization=1e5", "id-field=id");

writeFileSync(join(work, "regions.json"), JSON.stringify(admin1));
mkdirSync(join(work, "admin1"));
mapshaper(join(work, "regions.json"), "-simplify", "12%", "keep-shapes", "-split", "cc", "-o", `${work}/admin1/`, "format=topojson", "quantization=1e4", "id-field=id", "singles");
for (const file of readdirSync(join(work, "admin1"))) {
  const cc = file.replace(/\.json$/, "").split("-").pop();
  if (!withRegions.has(cc)) continue;
  // One object name for every country, and no field the map does not read.
  const topology = JSON.parse(readFileSync(join(work, "admin1", file), "utf8"));
  const [layer] = Object.values(topology.objects);
  for (const g of layer.geometries) g.properties = { name: g.properties.name };
  writeFileSync(`public/geo/admin1/${cc}.json`, JSON.stringify({ ...topology, objects: { regions: layer } }));
}

rmSync(work, { recursive: true, force: true });
console.log(`countries ${countries.length}, regions ${regions.length}, cities ${cities.length}, airports ${Object.keys(airports).length}`);
