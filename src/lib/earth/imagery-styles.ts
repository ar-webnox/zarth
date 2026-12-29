import { globeConfig } from "@/lib/config";
import type { CesiumNamespace } from "@/lib/cesium/types";
import type * as CesiumModule from "cesium";
import type { MapStyle } from "./types";

/**
 * The non-satellite base maps. All are key-less public tile services with their own
 * usage policies (see README); each URL can be replaced through environment
 * variables with a provider you have an agreement with.
 */
interface TileStyle {
  label: string;
  url: string;
  maximumLevel: number;
  credit: string;
}

const env = {
  streets: process.env.NEXT_PUBLIC_STREETS_URL,
  terrain: process.env.NEXT_PUBLIC_TERRAIN_MAP_URL,
  topo: process.env.NEXT_PUBLIC_TOPO_URL,
  dark: process.env.NEXT_PUBLIC_DARK_URL,
};

export const TILE_STYLES: Record<Exclude<MapStyle, "satellite">, TileStyle> = {
  streets: {
    label: "OpenStreetMap",
    url: env.streets || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maximumLevel: 19,
    credit: "© OpenStreetMap contributors",
  },
  terrain: {
    label: "Esri World Terrain",
    url: env.terrain || "https://services.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}",
    maximumLevel: 9,
    credit: "Terrain base: Esri, USGS, NOAA",
  },
  topo: {
    label: "OpenTopoMap",
    url: env.topo || "https://tile.opentopomap.org/{z}/{x}/{y}.png",
    maximumLevel: 17,
    credit: "© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)",
  },
  dark: {
    label: "CARTO Dark Matter",
    url: env.dark || "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    maximumLevel: 19,
    credit: "© OpenStreetMap contributors © CARTO",
  },
};

export const STYLE_LABELS: Record<MapStyle, string> = {
  satellite: "Satellite",
  streets: "Street map",
  terrain: "Terrain",
  topo: "Topographic",
  dark: "Dark map",
};

export function createTileProvider(Cesium: CesiumNamespace, style: Exclude<MapStyle, "satellite">): CesiumModule.UrlTemplateImageryProvider {
  const s = TILE_STYLES[style];
  return new Cesium.UrlTemplateImageryProvider({ url: s.url, maximumLevel: s.maximumLevel, credit: s.credit });
}

/** NASA's night-lights composite (public, no key): only drawn on the night side. */
export function createNightLightsProvider(Cesium: CesiumNamespace): CesiumModule.UrlTemplateImageryProvider {
  return new Cesium.UrlTemplateImageryProvider({
    url:
      process.env.NEXT_PUBLIC_NIGHT_LIGHTS_URL ||
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg",
    maximumLevel: 8,
    credit: "Night lights: NASA Earth Observatory / GIBS (2012)",
  });
}

export const usesIonBuildings = () => Boolean(globeConfig.ionToken);
