import type { Extent } from "@/lib/geocoding/types";
import type { AreaGeometry, Countries, CountryShape, PolygonRings, Ring } from "./types";

export const polygonsOf = (g: AreaGeometry): PolygonRings[] => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);

export function boxOfRing(ring: Ring): Extent {
  let w = 180, s = 90, e = -180, n = -90;
  for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function inPolygon(lon: number, lat: number, polygon: PolygonRings): boolean {
  if (!inRing(lon, lat, polygon[0])) return false;
  for (let h = 1; h < polygon.length; h++) if (inRing(lon, lat, polygon[h])) return false;
  return true;
}

const inBox = (lon: number, lat: number, [w, s, e, n]: Extent) => lon >= w && lon <= e && lat >= s && lat <= n;

/** The country under a point, if any. */
export function countryAt(countries: Countries, lat: number, lon: number): CountryShape | undefined {
  return countries.shapes.find((c) =>
    c.polygons.some((poly, i) => inBox(lon, lat, c.boxes[i]) && inPolygon(lon, lat, poly)),
  );
}

export interface WaterShape {
  id: string;
  polygons: PolygonRings[];
  boxes: Extent[];
}

/** The most specific (smallest) ocean or sea polygon under a point. */
export function waterAt<T extends WaterShape>(waters: readonly T[], lat: number, lon: number): T | undefined {
  let best: T | undefined;
  let bestSize = Infinity;
  for (const water of waters) {
    water.polygons.forEach((poly, i) => {
      const box = water.boxes[i];
      if (!inBox(lon, lat, box)) return;
      const size = (box[2] - box[0]) * (box[3] - box[1]);
      if (size < bestSize && inPolygon(lon, lat, poly)) {
        best = water;
        bestSize = size;
      }
    });
  }
  return best;
}
