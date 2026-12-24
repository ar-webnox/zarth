import { globeConfig, type ImageryMode } from "@/lib/config";
import type { CesiumNamespace } from "./types";
import type * as CesiumModule from "cesium";

export interface BaseImagery {
  layer: CesiumModule.ImageryLayer;
  mode: ImageryMode;
  label: string;
  /** True when the requested source failed and a fallback is in use. */
  fellBack: boolean;
}

const ESRI_URL = "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";

const LABELS: Record<ImageryMode, string> = {
  esri: "Esri World Imagery",
  ion: "Cesium World Imagery",
  custom: "Custom imagery",
  offline: "Natural Earth II (offline)",
};

async function createProvider(
  Cesium: CesiumNamespace,
  mode: ImageryMode,
): Promise<CesiumModule.ImageryProvider> {
  switch (mode) {
    case "esri":
      return Cesium.ArcGisMapServerImageryProvider.fromUrl(ESRI_URL, { enablePickFeatures: false });
    case "ion": {
      if (!globeConfig.ionToken) throw new Error("NEXT_PUBLIC_CESIUM_ION_TOKEN is not set.");
      Cesium.Ion.defaultAccessToken = globeConfig.ionToken;
      return Cesium.createWorldImageryAsync({ style: Cesium.IonWorldImageryStyle.AERIAL });
    }
    case "custom": {
      if (!globeConfig.customUrlTemplate) throw new Error("NEXT_PUBLIC_IMAGERY_URL_TEMPLATE is not set.");
      return new Cesium.UrlTemplateImageryProvider({
        url: globeConfig.customUrlTemplate,
        maximumLevel: globeConfig.customMaxLevel,
        credit: globeConfig.customCredit || undefined,
      });
    }
    case "offline":
    default:
      return Cesium.TileMapServiceImageryProvider.fromUrl(
        Cesium.buildModuleUrl("Assets/Textures/NaturalEarthII"),
      );
  }
}

/** Builds the base imagery layer, falling back to the bundled offline imagery if the primary fails. */
export async function createBaseImagery(
  Cesium: CesiumNamespace,
  requested: ImageryMode = globeConfig.imageryMode,
): Promise<BaseImagery> {
  try {
    const provider = await createProvider(Cesium, requested);
    return {
      layer: new Cesium.ImageryLayer(provider),
      mode: requested,
      label: LABELS[requested],
      fellBack: false,
    };
  } catch (error) {
    if (requested === "offline") throw error;
    console.warn(`[zarth] "${requested}" imagery unavailable, using the offline fallback.`, error);
    const provider = await createProvider(Cesium, "offline");
    return {
      layer: new Cesium.ImageryLayer(provider),
      mode: "offline",
      label: LABELS.offline,
      fellBack: true,
    };
  }
}

export const offlineImageryLabel = LABELS.offline;
