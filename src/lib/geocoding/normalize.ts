import type { Extent, Place, PlaceKind } from "./types";

/**
 * Pure converters from each provider's JSON into our Place model.
 * Everything here is defensive: providers are third-party and shapes can drift.
 */

const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number.parseFloat(v) : typeof v === "number" ? v : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
};
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const validCoord = (lat?: number, lon?: number): lat is number =>
  lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

function uniq(parts: Array<string | undefined>, exclude?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    const key = p.toLowerCase();
    if (key === exclude?.toLowerCase() || seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Keeps the most specific part and the last two (usually region and country). */
function joinHierarchy(parts: string[]): string {
  const list = parts.length > 3 ? [parts[0], ...parts.slice(-2)] : parts;
  return list.join(", ");
}

/* ───────────────────────── Photon ───────────────────────── */

const PHOTON_PLACE_KINDS: Record<string, PlaceKind> = {
  city: "city",
  town: "town",
  village: "village",
  hamlet: "village",
  suburb: "district",
  neighbourhood: "district",
  neighborhood: "district",
  borough: "district",
  quarter: "district",
  city_block: "district",
  district: "district",
  island: "natural",
  islet: "natural",
  archipelago: "natural",
  state: "region",
  region: "region",
  province: "region",
  county: "region",
  municipality: "town",
  country: "country",
  sea: "water",
  ocean: "water",
  locality: "place",
};

function photonKind(p: Record<string, unknown>): PlaceKind {
  const key = str(p.osm_key) ?? "";
  const value = str(p.osm_value) ?? "";
  const type = str(p.type) ?? "";

  if (type === "country") return "country";
  if (key === "place" && PHOTON_PLACE_KINDS[value]) return PHOTON_PLACE_KINDS[value];
  if (key === "boundary") {
    if (type === "state" || type === "county") return "region";
    if (type === "city") return "city";
    if (type === "district") return "district";
    if (value === "national_park" || value === "protected_area") return "natural";
  }
  if (key === "natural") {
    return ["water", "bay", "strait", "sea", "ocean", "reef", "coastline", "cape"].includes(value) ? "water" : "natural";
  }
  if (key === "waterway" || key === "water") return "water";
  if (["tourism", "historic", "leisure", "man_made", "aeroway", "amenity", "railway", "building"].includes(key)) return "landmark";
  if (key === "highway") return "address";
  if (type === "state") return "region";
  if (type === "city") return "city";
  if (type === "street" || type === "house") return "address";
  return "place";
}

export function parsePhoton(json: unknown): Place[] {
  const features = (json as { features?: unknown[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: Place[] = [];

  for (const raw of features) {
    const f = raw as { geometry?: { coordinates?: unknown[] }; properties?: Record<string, unknown> };
    const p = f?.properties ?? {};
    const lon = num(f?.geometry?.coordinates?.[0]);
    const lat = num(f?.geometry?.coordinates?.[1]);
    if (!validCoord(lat, lon)) continue;

    const key = str(p.osm_key);
    const value = str(p.osm_value);
    // Skip street-level noise that isn't a destination.
    if (key === "building" || key === "highway" || value === "house" || value === "apartments") continue;

    const kind = photonKind(p);
    const name = str(p.name) ?? (kind === "address" ? str(p.street) : undefined);
    if (!name) continue;

    const country = str(p.country);
    const state = str(p.state);
    const city = str(p.city);
    const local = str(p.district) ?? str(p.locality) ?? str(p.county);
    let subtitle = "";
    if (kind !== "country") {
      subtitle = joinHierarchy(uniq([kind === "region" ? undefined : local, kind === "region" ? undefined : city, state, country], name));
    }

    const ext = Array.isArray(p.extent) ? (p.extent as unknown[]).map(num) : [];
    let extent: Extent | undefined;
    if (ext.length === 4 && ext.every((v) => v !== undefined)) {
      // Photon: [minLon, maxLat, maxLon, minLat]
      extent = [ext[0] as number, ext[3] as number, ext[2] as number, ext[1] as number];
    }

    const osmTypeRaw = str(p.osm_type);
    const osmType = osmTypeRaw === "N" ? "node" : osmTypeRaw === "W" ? "way" : osmTypeRaw === "R" ? "relation" : undefined;
    const osmId = num(p.osm_id);

    out.push({
      id: osmType && osmId !== undefined ? `osm:${osmType}${osmId}` : `photon:${lat.toFixed(4)},${(lon as number).toFixed(4)}:${name}`,
      name,
      subtitle,
      kind,
      latitude: lat,
      longitude: lon as number,
      extent,
      country,
      countryCode: str(p.countrycode)?.toUpperCase(),
      region: state,
      osm: osmType && osmId !== undefined ? { type: osmType, id: osmId } : undefined,
      source: "photon",
    });
  }
  return dedupe(out);
}

/* ───────────────────────── Nominatim ───────────────────────── */

function nominatimKind(r: Record<string, unknown>): PlaceKind {
  const addressType = str(r.addresstype) ?? "";
  const type = str(r.type) ?? "";
  const category = str(r.category) ?? str(r.class) ?? "";

  if (addressType === "country" || type === "country") return "country";
  if (["state", "region", "province", "state_district", "county", "municipality"].includes(addressType)) return "region";
  if (addressType === "city") return "city";
  if (addressType === "town") return "town";
  if (["village", "hamlet", "isolated_dwelling"].includes(addressType)) return "village";
  if (["suburb", "city_district", "district", "neighbourhood", "quarter", "borough"].includes(addressType)) return "district";
  if (category === "place" && ["island", "islet", "archipelago"].includes(type)) return "natural";
  if (category === "natural") return ["water", "bay", "strait", "sea", "reef", "cape"].includes(type) ? "water" : "natural";
  if (category === "waterway" || category === "water") return "water";
  if (["tourism", "historic", "leisure", "man_made", "aeroway", "amenity", "railway"].includes(category)) return "landmark";
  if (category === "highway" || category === "building") return "address";
  if (category === "boundary" && type === "administrative") return "region";
  return "place";
}

export function parseNominatimOne(raw: unknown): Place | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const lat = num(r.lat);
  const lon = num(r.lon);
  if (!validCoord(lat, lon)) return null;

  const address = (r.address ?? {}) as Record<string, unknown>;
  const display = str(r.display_name) ?? "";
  const name = str(r.name) ?? display.split(",")[0]?.trim();
  if (!name) return null;

  const kind = nominatimKind(r);
  const country = str(address.country);
  const state = str(address.state) ?? str(address.region);
  const city = str(address.city) ?? str(address.town) ?? str(address.village) ?? str(address.municipality);
  const local = str(address.suburb) ?? str(address.city_district) ?? str(address.neighbourhood) ?? str(address.county);

  let subtitle = "";
  if (kind !== "country") {
    subtitle = joinHierarchy(uniq([kind === "region" ? undefined : local, kind === "region" ? undefined : city, state, country], name));
    if (!subtitle && display) subtitle = joinHierarchy(uniq(display.split(",").map((s) => s.trim()).slice(1)));
  }

  const bb = Array.isArray(r.boundingbox) ? (r.boundingbox as unknown[]).map(num) : [];
  let extent: Extent | undefined;
  if (bb.length === 4 && bb.every((v) => v !== undefined)) {
    // Nominatim: [south, north, west, east]
    extent = [bb[2] as number, bb[0] as number, bb[3] as number, bb[1] as number];
  }

  const osmTypeRaw = str(r.osm_type);
  const osmType = osmTypeRaw === "node" || osmTypeRaw === "way" || osmTypeRaw === "relation" ? osmTypeRaw : undefined;
  const osmId = num(r.osm_id);

  return {
    id: osmType && osmId !== undefined ? `osm:${osmType}${osmId}` : `nominatim:${lat.toFixed(4)},${(lon as number).toFixed(4)}:${name}`,
    name,
    subtitle,
    kind,
    latitude: lat,
    longitude: lon as number,
    extent,
    country,
    countryCode: str(address.country_code)?.toUpperCase(),
    region: state,
    osm: osmType && osmId !== undefined ? { type: osmType, id: osmId } : undefined,
    source: "nominatim",
  };
}

export function parseNominatim(json: unknown): Place[] {
  if (!Array.isArray(json)) return [];
  return dedupe(json.map(parseNominatimOne).filter((p): p is Place => p !== null));
}

/* ───────────────────────── Open-Meteo ───────────────────────── */

function openMeteoKind(r: Record<string, unknown>): PlaceKind {
  const code = str(r.feature_code) ?? "";
  const population = num(r.population) ?? 0;
  if (code.startsWith("PCL")) return "country";
  if (code.startsWith("ADM")) return "region";
  if (code === "PPLX") return "district";
  if (code.startsWith("PPL")) {
    if (code === "PPLC" || code === "PPLA" || code === "PPLA2" || population >= 100_000) return "city";
    return population >= 5_000 ? "town" : "village";
  }
  if (["MT", "MTS", "PK", "PKS", "VLC", "HLL", "ISL", "ISLS", "DSRT", "CAPE", "PEN"].includes(code)) return "natural";
  if (["LK", "STM", "SEA", "BAY", "OCN", "GULF", "STRT", "RF"].includes(code)) return "water";
  return "landmark";
}

export function parseOpenMeteo(json: unknown): Place[] {
  const results = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: Place[] = [];
  for (const raw of results) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const lat = num(r.latitude);
    const lon = num(r.longitude);
    const name = str(r.name);
    if (!name || !validCoord(lat, lon)) continue;
    const kind = openMeteoKind(r);
    const country = str(r.country);
    const admin1 = str(r.admin1);
    out.push({
      id: `geonames:${num(r.id) ?? `${lat.toFixed(3)},${(lon as number).toFixed(3)}`}`,
      name,
      subtitle: kind === "country" ? "" : joinHierarchy(uniq([str(r.admin2), admin1, country], name)),
      kind,
      latitude: lat,
      longitude: lon as number,
      country,
      countryCode: str(r.country_code)?.toUpperCase(),
      region: admin1,
      elevation: num(r.elevation),
      population: num(r.population),
      timezone: str(r.timezone),
      source: "open-meteo",
    });
  }
  return dedupe(out);
}

/* ───────────────────────── shared ───────────────────────── */

function dedupe(places: Place[]): Place[] {
  const seen = new Set<string>();
  return places.filter((p) => {
    const key = `${p.name.toLowerCase()}|${p.subtitle.toLowerCase()}|${p.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
