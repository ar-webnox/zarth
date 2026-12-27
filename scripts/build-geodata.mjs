// Builds the compact geographic datasets in public/data/geo from open sources.
//
//   Natural Earth (public domain) ........ boundaries, cities, rivers, lakes, seas, landforms
//   mledoze/countries (ODbL) ............. capitals, area, languages, currencies, borders
//
// The generated files are committed, so you only need to run this if you want to
// refresh the data:   node scripts/build-geodata.mjs [--src ./natural-earth-cache]
// Source files are downloaded once into the cache folder (default: .geodata-cache).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcArg = process.argv.indexOf("--src");
const cache = path.resolve(srcArg > -1 ? process.argv[srcArg + 1] : path.join(root, ".geodata-cache"));
const out = path.join(root, "public", "data", "geo");
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const SOURCES = {
  countries: `${NE}/ne_50m_admin_0_countries.geojson`,
  places: `${NE}/ne_10m_populated_places_simple.geojson`,
  rivers: `${NE}/ne_50m_rivers_lake_centerlines.geojson`,
  lakes: `${NE}/ne_50m_lakes.geojson`,
  marine: `${NE}/ne_50m_geography_marine_polys.geojson`,
  regions: `${NE}/ne_10m_geography_regions_polys.geojson`,
  peaks: `${NE}/ne_10m_geography_regions_elevation_points.geojson`,
  facts: "https://raw.githubusercontent.com/mledoze/countries/master/dist/countries.json",
};

async function load(key) {
  const file = path.join(cache, `${key}.json`);
  if (!existsSync(file)) {
    console.log(`  downloading ${key}…`);
    const res = await fetch(SOURCES[key]);
    if (!res.ok) throw new Error(`${key}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Natural Earth writes many names in capitals ("PLATEAU OF TIBET"): make them readable. */
function cleanName(name) {
  const text = name.replace(/\s+/g, " ").trim();
  if (text !== text.toLocaleUpperCase("en")) return text;
  return text
    .toLocaleLowerCase("en")
    .replace(/(^|[\s\-(/.])(\p{L})/gu, (_, sep, ch) => sep + ch.toLocaleUpperCase("en"))
    .replace(/(?<=\s)(Of|The|And|De|Del|Da|Do)(?=\s)/g, (w) => w.toLowerCase());
}

/* ───────────── geometry helpers ───────────── */

const r2 = (n) => Math.round(n * 100) / 100;
const r1 = (n) => Math.round(n * 10) / 10;

/** Iterative Douglas–Peucker on [lon, lat] points. */
function simplify(points, tol) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0;
    let idx = -1;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      let d2;
      if (len2 === 0) d2 = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        d2 = (px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2;
      }
      if (d2 > max) {
        max = d2;
        idx = i;
      }
    }
    if (max > t2 && idx > -1) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function dedupe(points) {
  const res = [];
  for (const p of points) {
    const last = res[res.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) res.push(p);
  }
  return res;
}

const ringArea = (ring) => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(a / 2);
};

function simplifyRing(ring, tol, decimals = 2) {
  const round = decimals === 1 ? r1 : r2;
  let pts = dedupe(simplify(ring, tol).map(([x, y]) => [round(x), round(y)]));
  if (pts.length < 4) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) pts.push([...first]);
  return pts.length >= 4 ? pts : null;
}

/** Simplifies a Polygon/MultiPolygon, dropping tiny parts (but never the largest). */
function simplifyGeometry(geom, tol, minArea, decimals = 2) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const sized = polys.map((p) => ({ p, area: ringArea(p[0]) })).sort((a, b) => b.area - a.area);
  const parts = [];
  sized.forEach(({ p, area }, i) => {
    if (i > 0 && area < minArea) return;
    const outer = simplifyRing(p[0], tol, decimals);
    if (!outer) return;
    const holes = p.slice(1).filter((h) => ringArea(h) > minArea * 2).map((h) => simplifyRing(h, tol, decimals)).filter(Boolean);
    parts.push([outer, ...holes]);
  });
  if (!parts.length) {
    const outer = simplifyRing(sized[0].p[0], tol / 4, decimals);
    if (outer) parts.push([outer]);
  }
  if (!parts.length) return null;
  return parts.length === 1 ? { type: "Polygon", coordinates: parts[0] } : { type: "MultiPolygon", coordinates: parts };
}

const polysOf = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);

function bboxOf(geom) {
  let w = 181, s = 91, e = -181, n = -91;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      if (c[0] < w) w = c[0];
      if (c[0] > e) e = c[0];
      if (c[1] < s) s = c[1];
      if (c[1] > n) n = c[1];
    } else c.forEach(walk);
  };
  walk(geom.coordinates);
  return [w, s, e, n];
}

function pip(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygonParts(x, y, parts) {
  for (const poly of parts) {
    if (!pip(x, y, poly[0])) continue;
    let hole = false;
    for (let h = 1; h < poly.length; h++) if (pip(x, y, poly[h])) hole = true;
    if (!hole) return true;
  }
  return false;
}

/** Area-weighted centroid of the largest ring, falling back to a point that is inside it. */
function labelPoint(geom) {
  const polys = polysOf(geom);
  const largest = polys.map((p) => ({ p, a: ringArea(p[0]) })).sort((a, b) => b.a - a.a)[0].p;
  const ring = largest[0];
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f;
    cx += (ring[j][0] + ring[i][0]) * f;
    cy += (ring[j][1] + ring[i][1]) * f;
  }
  let pt = a ? [cx / (3 * a), cy / (3 * a)] : ring[0];
  if (!pip(pt[0], pt[1], ring)) {
    // thin or curved shape: use the ring vertex nearest to the centroid
    pt = ring.reduce((best, v) => (Math.hypot(v[0] - pt[0], v[1] - pt[1]) < Math.hypot(best[0] - pt[0], best[1] - pt[1]) ? v : best), ring[0]);
  }
  return [r2(pt[0]), r2(pt[1])];
}

const sampleEvery = (arr, max) => {
  if (arr.length <= max) return arr;
  const step = arr.length / max;
  return Array.from({ length: max }, (_, i) => arr[Math.floor(i * step)]);
};

/* ───────────── build ───────────── */

console.log("Building ZARTH geographic data…");
const [countriesSrc, placesSrc, riversSrc, lakesSrc, marineSrc, regionsSrc, peaksSrc, facts] = await Promise.all(
  ["countries", "places", "rivers", "lakes", "marine", "regions", "peaks", "facts"].map(load),
);

/* 1. Countries: boundaries + facts */
const factsByA3 = new Map(facts.map((f) => [f.cca3, f]));
const A3_TO_FACTS = { KOS: "UNK" }; // Natural Earth uses KOS for Kosovo

const countryFeatures = [];
const countryInfo = {};
const countryParts = []; // for point-in-polygon lookups during the build

for (const f of countriesSrc.features) {
  const p = f.properties;
  if (p.CONTINENT === "Seven seas (open ocean)") continue;
  const id = p.ADM0_A3;
  const iso3 = p.ISO_A3_EH && p.ISO_A3_EH !== "-99" ? p.ISO_A3_EH : A3_TO_FACTS[id] ?? id;
  const iso2 = p.ISO_A2_EH && p.ISO_A2_EH !== "-99" ? p.ISO_A2_EH : undefined;
  const geometry = simplifyGeometry(f.geometry, 0.06, 0.04);
  if (!geometry) continue;
  const parts = polysOf(geometry);
  countryParts.push({ id, parts, bbox: bboxOf(geometry) });

  countryFeatures.push({
    type: "Feature",
    properties: { id, n: p.NAME, lr: p.LABELRANK, lx: r2(p.LABEL_X), ly: r2(p.LABEL_Y) },
    geometry,
  });

  const fx = factsByA3.get(iso3);
  const info = {
    name: p.NAME_LONG && p.NAME_LONG !== p.NAME ? p.NAME : p.NAME,
    official: fx?.name?.official ?? p.FORMAL_EN ?? undefined,
    iso2: iso2 ?? fx?.cca2,
    iso3,
    continent: p.CONTINENT,
    subregion: p.SUBREGION,
    population: p.POP_EST > 0 ? Math.round(p.POP_EST) : undefined,
    populationYear: p.POP_YEAR > 0 ? p.POP_YEAR : undefined,
    area: fx?.area > 0 ? Math.round(fx.area) : undefined,
    capitals: fx?.capital?.length ? fx.capital : undefined,
    languages: fx?.languages ? Object.values(fx.languages) : undefined,
    currencies: fx?.currencies ? Object.entries(fx.currencies).map(([code, c]) => ({ code, name: c.name, symbol: c.symbol })) : undefined,
    borders: fx?.borders?.length ? fx.borders : undefined,
    landlocked: fx ? fx.landlocked : undefined,
    tld: fx?.tld?.[0],
    calling: fx?.idd?.root ? `${fx.idd.root}${fx.idd.suffixes?.length === 1 ? fx.idd.suffixes[0] : ""}` : undefined,
    flag: fx?.flag,
    demonym: fx?.demonyms?.eng?.m,
    independent: fx?.independent,
    unMember: fx?.unMember,
    type: p.TYPE,
  };
  for (const k of Object.keys(info)) if (info[k] === undefined || info[k] === null || (Array.isArray(info[k]) && !info[k].length)) delete info[k];
  countryInfo[id] = info;
}
// Borders are listed by ISO alpha-3; translate to our ids.
const idByIso3 = new Map(Object.entries(countryInfo).map(([id, i]) => [i.iso3, id]));
for (const info of Object.values(countryInfo)) {
  if (info.borders) {
    info.borders = info.borders.map((b) => idByIso3.get(b)).filter(Boolean);
    if (!info.borders.length) delete info.borders;
  }
}

const countryAt = (x, y) => {
  for (const c of countryParts) {
    const [w, s, e, n] = c.bbox;
    if (x < w || x > e || y < s || y > n) continue;
    if (inPolygonParts(x, y, c.parts)) return c.id;
  }
  return undefined;
};

/** Up to `max` countries a feature touches, most-hit first. */
function countriesTouching(points, max = 5) {
  const hits = new Map();
  for (const [x, y] of points) {
    const id = countryAt(x, y);
    if (id) hits.set(id, (hits.get(id) ?? 0) + 1);
  }
  return [...hits.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([id]) => id);
}

/* 2. Cities (capitals + every place of 150k+) */
const idByName = new Map(Object.entries(countryInfo).map(([id, i]) => [i.name, id]));
const cities = [];
for (const f of placesSrc.features) {
  const p = f.properties;
  const isCapital = p.adm0cap === 1 && p.featurecla.startsWith("Admin-0 capital");
  if (!isCapital && p.pop_max < 150_000) continue;
  if (p.featurecla === "Scientific station" || p.featurecla === "Meteorological Station" || p.featurecla === "Historic place") continue;
  const a3 = countryInfo[p.adm0_a3] ? p.adm0_a3 : idByName.get(p.adm0name) ?? countryAt(p.longitude, p.latitude);
  if (!a3) continue;
  cities.push([p.name, r2(p.latitude), r2(p.longitude), Math.round(p.pop_max), a3, isCapital ? 1 : 0, p.adm1name || ""]);
}
cities.sort((a, b) => b[3] - a[3]);
// Attach capital coordinates to the country info (handy for the country card)
for (const c of cities) {
  if (c[5] === 1 && countryInfo[c[4]] && !countryInfo[c[4]].capitalCoords) {
    if (!countryInfo[c[4]].capitals || countryInfo[c[4]].capitals.some((n) => n.toLowerCase() === c[0].toLowerCase()) || countryInfo[c[4]].capitals.length === 0) {
      countryInfo[c[4]].capitalCoords = [c[1], c[2]];
    }
  }
}

/* 3. Physical features (points with bbox) */
const REGION_SUB = {
  Desert: "desert", Plateau: "plateau", Plain: "plain", Basin: "basin", Peninsula: "peninsula", "Pen/cape": "peninsula",
  Delta: "delta", Valley: "valley", Lowland: "plain", Tundra: "region", Isthmus: "region", Wetlands: "region",
  Gorge: "valley", Depression: "basin", Foothills: "region", Geoarea: "region",
};
const features = []; // [name, cat, sub, lat, lon, rank, extra, w,s,e,n, [countries]]
const seen = new Set();
for (const f of regionsSrc.features) {
  const p = f.properties;
  const cls = p.FEATURECLA;
  if (!p.NAME || !f.geometry) continue;
  const name = cleanName(p.NAME);
  let cat;
  let sub = "";
  if (cls === "Range/mtn") cat = "mountain", (sub = "range");
  else if (cls === "Island" || cls === "Island group") cat = "island", (sub = cls === "Island" ? "island" : "archipelago");
  else if (REGION_SUB[cls]) cat = "region", (sub = REGION_SUB[cls]);
  else continue;
  const key = `${cat}|${name}`;
  if (seen.has(key)) continue;
  const rank = p.SCALERANK ?? 5;
  if (cat === "island" && rank > 3) continue; // keeps the list useful and small
  if (cat !== "island" && rank > 5) continue;
  seen.add(key);
  const geom = f.geometry;
  const [lx, ly] = labelPoint(geom);
  const bb = bboxOf(geom).map(r1);
  const sample = polysOf(geom).flatMap((poly) => sampleEvery(poly[0], 30));
  features.push([name, cat, sub, ly, lx, rank, "", ...bb, countriesTouching(sample)]);
}
for (const f of peaksSrc.features) {
  const p = f.properties;
  if (!p.name || !(p.elevation > 0)) continue;
  const [x, y] = f.geometry.coordinates;
  const key = `mountain|${p.name}`;
  if (seen.has(key)) continue;
  seen.add(key);
  // Summits often sit on a border: list the neighbouring countries the source names too.
  const nations = [p.nation1, p.nation2].map((n) => n && idByName.get(n)).filter(Boolean);
  const at = countryAt(x, y);
  // Manual correction: the source has no nations for these well-known border summits.
  const shared = { "Mount Everest": ["NPL", "CHN"], K2: ["PAK", "CHN"], Kangchenjunga: ["NPL", "IND"] }[p.name] ?? [];
  const touching = [...new Set([...shared, ...nations, ...(at ? [at] : [])])];
  features.push([cleanName(p.name), "mountain", "peak", r2(y), r2(x), p.scalerank ?? 5, Math.round(p.elevation), r2(x), r2(y), r2(x), r2(y), touching]);
}

/* 4. Rivers (grouped by name) */
const riverMap = new Map();
for (const f of riversSrc.features) {
  const p = f.properties;
  if (p.featurecla !== "River" || !p.name || (p.scalerank ?? 9) > 5) continue;
  const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const entry = riverMap.get(p.name) ?? { name: cleanName(p.name), rank: p.scalerank, lines: [] };
  entry.rank = Math.min(entry.rank, p.scalerank);
  for (const line of lines) {
    const s = simplify(line, 0.05).map(([x, y]) => [r1(x), r1(y)]);
    if (s.length > 1) entry.lines.push(dedupe(s));
  }
  riverMap.set(p.name, entry);
}
const rivers = [...riverMap.values()].map((r) => {
  const all = r.lines.flat();
  const mid = all[Math.floor(all.length / 2)];
  const bb = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))];
  return { n: r.name, k: r.rank, p: mid, b: bb, a: countriesTouching(sampleEvery(all, 60)), l: r.lines };
});

/* 5. Lakes (named, largest first) */
const lakeMap = new Map();
for (const f of lakesSrc.features) {
  const p = f.properties;
  if (!p.name) continue;
  const area = polysOf(f.geometry).reduce((s, poly) => s + ringArea(poly[0]), 0);
  const prev = lakeMap.get(p.name);
  if (!prev || area > prev.area) lakeMap.set(p.name, { f, area, rank: p.scalerank });
}
const lakes = [...lakeMap.values()]
  .sort((a, b) => b.area - a.area)
  .slice(0, 140)
  .map(({ f, area }, index) => {
    // Rank by size so only the great lakes appear from far away.
    const rank = index < 10 ? 0 : index < 28 ? 1 : index < 70 ? 2 : 3;
    const geom = simplifyGeometry(f.geometry, 0.04, 0.005, 2);
    if (!geom) return null;
    const [lx, ly] = labelPoint(geom);
    return { n: cleanName(f.properties.name), k: rank, p: [lx, ly], b: bboxOf(geom).map(r1), a: countriesTouching(polysOf(geom).flatMap((poly) => sampleEvery(poly[0], 30))), g: geom, area };
  })
  .filter(Boolean);

/* 6. Oceans and seas */
const MARINE_RANK = { ocean: 0, sea: 1, gulf: 2, bay: 2, strait: 3, channel: 3, sound: 3, reef: 3, river: 4 };
const waters = marineSrc.features
  .filter((f) => f.properties.name && f.properties.featurecla !== "river")
  .map((f) => {
    const geom = simplifyGeometry(f.geometry, f.properties.featurecla === "ocean" ? 0.4 : 0.1, 0.05, 1);
    if (!geom) return null;
    const [lx, ly] = labelPoint(geom);
    return { n: cleanName(f.properties.name), t: f.properties.featurecla, k: MARINE_RANK[f.properties.featurecla] ?? 3, p: [lx, ly], b: bboxOf(geom).map(r1), g: geom };
  })
  .filter(Boolean);

/* 7. Write */
const write = (name, data) => {
  const text = JSON.stringify(data);
  writeFileSync(path.join(out, name), text);
  console.log(`  ${name.padEnd(20)} ${(text.length / 1024).toFixed(0).padStart(5)} KB`);
};

write("countries.json", { type: "FeatureCollection", features: countryFeatures });
write("country-info.json", countryInfo);
write("cities.json", cities);
write("features.json", features);
write("rivers.json", rivers);
write("lakes.json", lakes.map(({ area, ...rest }) => rest));
write("waters.json", waters);
console.log("Done. (landmarks.json is hand-curated and not generated.)");
