import type { Extent, PlaceKind } from "@/lib/geocoding/types";
import { boxOfRing, polygonsOf, type WaterShape } from "./spatial";
import type { AreaGeometry, Countries, CountryInfo, CountryShape, GeoItem, ItemLayer } from "./types";

/**
 * Progressive loaders for the bundled geographic data. Each file is fetched only
 * when something needs it, parsed once and kept in memory; the service worker and
 * HTTP cache take care of repeat visits. A failed load can simply be retried.
 */

const BASE = "/data/geo/";
const cache = new Map<string, Promise<unknown>>();

function once<T>(key: string, build: () => Promise<T>): Promise<T> {
  let pending = cache.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = build().catch((error) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
  }
  return pending;
}

const getJson = <T>(file: string): Promise<T> =>
  once(`file:${file}`, async () => {
    const res = await fetch(BASE + file);
    if (!res.ok) throw new Error(`Could not load ${file} (HTTP ${res.status})`);
    return (await res.json()) as T;
  });

/* ───────────── countries ───────────── */

interface CountryFile {
  features: { properties: { id: string; n: string; lr: number; lx: number; ly: number }; geometry: AreaGeometry }[];
}

export const loadCountries = (): Promise<Countries> =>
  once("countries", async () => {
    const [file, info] = await Promise.all([
      getJson<CountryFile>("countries.json"),
      getJson<Record<string, CountryInfo>>("country-info.json"),
    ]);
    const shapes: CountryShape[] = file.features.map(({ properties: p, geometry }) => {
      const polygons = polygonsOf(geometry);
      const boxes = polygons.map((poly) => boxOfRing(poly[0]));
      const size = ([w, s, e, n]: Extent) => (e - w) * (n - s);
      const mainExtent = boxes.reduce((a, b) => (size(b) > size(a) ? b : a));
      return { id: p.id, name: p.n, labelRank: p.lr, label: [p.ly, p.lx], polygons, boxes, mainExtent };
    });
    return { shapes, byId: new Map(shapes.map((s) => [s.id, s])), info };
  });

/* ───────────── marker layers ───────────── */

type CityRow = [name: string, lat: number, lon: number, pop: number, country: string, capital: 0 | 1, admin: string];
type FeatureRow = [
  name: string, cat: "mountain" | "island" | "region", sub: string, lat: number, lon: number,
  rank: number, elevation: number | "", w: number, s: number, e: number, n: number, countries: string[],
];
type LandmarkRow = [name: string, lat: number, lon: number, country: string, type: string, description: string];
interface RiverRow { n: string; k: number; p: [number, number]; b: Extent; a: string[]; l: [number, number][][] }
interface LakeRow { n: string; k: number; p: [number, number]; b: Extent; a: string[]; g: AreaGeometry }
interface WaterRow { n: string; t: string; k: number; p: [number, number]; b: Extent; g: AreaGeometry }

const cityRank = (pop: number) => (pop >= 5_000_000 ? 0 : pop >= 1_000_000 ? 1 : pop >= 500_000 ? 2 : 3);
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function cityItems(capitalsOnly: boolean): Promise<GeoItem[]> {
  const rows = await getJson<CityRow[]>("cities.json");
  return rows
    .filter((r) => (capitalsOnly ? r[5] === 1 : true))
    .map(([name, latitude, longitude, population, country, capital, admin]) => ({
      id: `${capitalsOnly ? "capitals" : "cities"}:${country}:${name}:${latitude},${longitude}`,
      layer: capitalsOnly ? ("capitals" as const) : ("cities" as const),
      name,
      type: capital ? "National capital" : admin ? `City in ${admin}` : "City",
      kind: "city" as PlaceKind,
      latitude,
      longitude,
      rank: cityRank(population),
      countries: [country],
      population: population > 0 ? population : undefined,
    }));
}

async function featureItems(cat: FeatureRow[1], layer: ItemLayer): Promise<GeoItem[]> {
  const rows = await getJson<FeatureRow[]>("features.json");
  return rows
    .filter((r) => r[1] === cat)
    .map(([name, , sub, latitude, longitude, rank, elevation, w, s, e, n, countries]) => ({
      id: `${layer}:${name}`,
      layer,
      name,
      type: sub === "range" ? "Mountain range" : sub === "peak" ? "Mountain peak" : titleCase(sub),
      kind: (cat === "mountain" ? "mountain" : cat === "island" ? "island" : "natural") as PlaceKind,
      latitude,
      longitude,
      rank,
      extent: e - w > 0.05 && n - s > 0.05 ? ([w, s, e, n] as Extent) : undefined,
      countries,
      elevation: typeof elevation === "number" ? elevation : undefined,
    }));
}

export type WaterItem = GeoItem & WaterShape;

export const loadWaters = (): Promise<WaterItem[]> =>
  once("waters", async () => {
    const rows = await getJson<WaterRow[]>("waters.json");
    return rows.map((r) => {
      const polygons = polygonsOf(r.g);
      return {
        id: `waters:${r.n}`,
        layer: "waters" as const,
        name: r.n,
        type: titleCase(r.t),
        kind: "water" as PlaceKind,
        latitude: r.p[1],
        longitude: r.p[0],
        rank: r.k,
        // Oceans straddle the antimeridian, so their box would be the whole planet.
        extent: r.b[2] - r.b[0] < 180 ? r.b : undefined,
        countries: [],
        polygons,
        boxes: polygons.map((p) => boxOfRing(p[0])),
      };
    });
  });

const builders: Record<ItemLayer, () => Promise<GeoItem[]>> = {
  capitals: () => cityItems(true),
  cities: () => cityItems(false),
  mountains: () => featureItems("mountain", "mountains"),
  islands: () => featureItems("island", "islands"),
  regions: () => featureItems("region", "regions"),
  landmarks: async () => {
    const rows = await getJson<LandmarkRow[]>("landmarks.json");
    return rows.map(([name, latitude, longitude, country, type, description]) => ({
      id: `landmarks:${name}`,
      layer: "landmarks" as const,
      name,
      type: titleCase(type),
      kind: "landmark" as PlaceKind,
      latitude,
      longitude,
      rank: 0,
      countries: [country],
      description,
    }));
  },
  rivers: async () => {
    const rows = await getJson<RiverRow[]>("rivers.json");
    return rows.map((r) => ({
      id: `rivers:${r.n}`,
      layer: "rivers" as const,
      name: r.n,
      type: "River",
      kind: "river" as PlaceKind,
      latitude: r.p[1],
      longitude: r.p[0],
      rank: r.k,
      extent: r.b,
      countries: r.a,
      lines: r.l,
    }));
  },
  lakes: async () => {
    const rows = await getJson<LakeRow[]>("lakes.json");
    return rows.map((r) => ({
      id: `lakes:${r.n}`,
      layer: "lakes" as const,
      name: r.n,
      type: "Lake",
      kind: "lake" as PlaceKind,
      latitude: r.p[1],
      longitude: r.p[0],
      rank: r.k,
      extent: r.b,
      countries: r.a,
      lines: polygonsOf(r.g).map((poly) => poly[0]),
    }));
  },
  waters: () => loadWaters(),
};

export const loadLayer = (layer: ItemLayer): Promise<GeoItem[]> => once(`layer:${layer}`, builders[layer]);
