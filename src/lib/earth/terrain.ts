import { globeConfig } from "@/lib/config";
import type { CesiumNamespace } from "@/lib/cesium/types";
import type * as CesiumModule from "cesium";

/**
 * Real elevation data.
 *  - With a Cesium ion token: Cesium World Terrain.
 *  - Otherwise: the open "Terrain Tiles" dataset on AWS (Terrarium encoding; no key),
 *    decoded in the browser into Cesium heightmaps.
 */

export interface TerrainSource {
  provider: CesiumModule.TerrainProvider;
  label: string;
}

const TERRARIUM_URL =
  process.env.NEXT_PUBLIC_TERRAIN_TILES_URL || "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const MAX_SOURCE_ZOOM = 13;
const SAMPLES = 65;
const MAX_MERCATOR_LAT = 85.0511;
const CACHE_SIZE = 48;
/** Land below sea level (Dead Sea, ~-430 m) is kept; deeper values are ocean floor and are flattened. */
const LOWEST_LAND = -440;

interface Tile {
  data: Uint8ClampedArray;
  size: number;
}

async function decodeTile(url: string): Promise<Tile> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Elevation tile HTTP ${res.status}`);
  const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const size = bitmap.width;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { data: ctx.getImageData(0, 0, size, size).data, size };
}

function createTerrariumProvider(Cesium: CesiumNamespace, onFailure: () => void): CesiumModule.TerrainProvider {
  const cache = new Map<string, Promise<Tile>>();
  const load = (z: number, x: number, y: number) => {
    const key = `${z}/${x}/${y}`;
    let tile = cache.get(key);
    if (!tile) {
      tile = decodeTile(TERRARIUM_URL.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
      cache.set(key, tile);
      tile.catch(() => cache.delete(key));
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
    }
    return tile;
  };

  // Geographic tiling covers the poles; each tile is resampled from Web Mercator sources.
  const tilingScheme = new Cesium.GeographicTilingScheme();

  return new Cesium.CustomHeightmapTerrainProvider({
    width: SAMPLES,
    height: SAMPLES,
    tilingScheme,
    credit: "Elevation: Terrain Tiles (AWS Open Data) — SRTM, GMTED, NED and others",
    callback: async (x: number, y: number, level: number) => {
      const rect = tilingScheme.tileXYToRectangle(x, y, level);
      const west = Cesium.Math.toDegrees(rect.west);
      const east = Cesium.Math.toDegrees(rect.east);
      const north = Cesium.Math.toDegrees(rect.north);
      const south = Cesium.Math.toDegrees(rect.south);
      const zoom = Math.min(level, MAX_SOURCE_ZOOM);
      const n = 2 ** zoom;
      const heights = new Float32Array(SAMPLES * SAMPLES);

      // Work out which source pixel each sample needs, then fetch those tiles once.
      const px = new Float64Array(SAMPLES);
      const py = new Float64Array(SAMPLES);
      for (let i = 0; i < SAMPLES; i++) {
        const lon = west + ((east - west) * i) / (SAMPLES - 1);
        px[i] = ((lon + 180) / 360) * n;
        const lat = north - ((north - south) * i) / (SAMPLES - 1);
        if (Math.abs(lat) > MAX_MERCATOR_LAT) py[i] = -1;
        else {
          const r = (lat * Math.PI) / 180;
          py[i] = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
        }
      }

      const needed = new Map<string, Tile | null>();
      const tileIndex = (v: number) => Math.min(Math.max(Math.floor(v), 0), n - 1);
      for (let j = 0; j < SAMPLES; j++) {
        if (py[j] < 0) continue;
        for (let i = 0; i < SAMPLES; i++) needed.set(`${tileIndex(px[i])}/${tileIndex(py[j])}`, null);
      }
      try {
        await Promise.all(
          [...needed.keys()].map(async (key) => {
            const [tx, ty] = key.split("/").map(Number);
            needed.set(key, await load(zoom, tx, ty));
          }),
        );
      } catch (error) {
        console.warn("[zarth] elevation tile unavailable", error);
        onFailure();
        return heights; // flat rather than broken
      }

      for (let j = 0; j < SAMPLES; j++) {
        if (py[j] < 0) continue;
        const ty = tileIndex(py[j]);
        for (let i = 0; i < SAMPLES; i++) {
          const tx = tileIndex(px[i]);
          const tile = needed.get(`${tx}/${ty}`)!;
          const u = Math.min(tile.size - 1, Math.max(0, Math.floor((px[i] - tx) * tile.size)));
          const v = Math.min(tile.size - 1, Math.max(0, Math.floor((py[j] - ty) * tile.size)));
          const o = (v * tile.size + u) * 4;
          const h = tile.data[o] * 256 + tile.data[o + 1] + tile.data[o + 2] / 256 - 32768;
          heights[j * SAMPLES + i] = h < LOWEST_LAND ? 0 : h;
        }
      }
      return heights;
    },
  });
}

/** Builds the terrain source, preferring ion when configured and falling back to open tiles. */
export async function createTerrain(Cesium: CesiumNamespace, onFailure: () => void): Promise<TerrainSource> {
  if (globeConfig.ionToken) {
    try {
      Cesium.Ion.defaultAccessToken = globeConfig.ionToken;
      const provider = await Cesium.createWorldTerrainAsync({ requestVertexNormals: true });
      return { provider, label: "Cesium World Terrain" };
    } catch (error) {
      console.warn("[zarth] Cesium World Terrain unavailable, using open elevation tiles", error);
    }
  }
  return { provider: createTerrariumProvider(Cesium, onFailure), label: "AWS Terrain Tiles" };
}
