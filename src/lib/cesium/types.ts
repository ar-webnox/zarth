import type * as CesiumModule from "cesium";

export type CesiumNamespace = typeof CesiumModule;

declare global {
  interface Window {
    Cesium?: CesiumNamespace;
    CESIUM_BASE_URL?: string;
  }
}

export type LoadPhase = "engine" | "imagery" | "scene" | "tiles" | "ready" | "error";

export interface LoadStatus {
  phase: LoadPhase;
  /** 0 – 1 */
  progress: number;
  message: string;
}

export interface Telemetry {
  /** Camera altitude above the ellipsoid, in metres. */
  altitude: number;
  /** Surface point under the screen centre or null when the view is pointed at space. */
  latitude: number | null;
  longitude: number | null;
  /** Compass heading in degrees, 0 = north. */
  heading: number;
  /** Camera pitch in degrees: -90 looks straight down, 0 looks at the horizon. */
  pitch: number;
  /** Ground elevation under the screen centre in metres; null when terrain is off. */
  elevation: number | null;
  /** Human-readable name of the active base imagery. */
  imageryLabel: string;
  /** True when the preferred imagery failed and the offline fallback is active. */
  imageryFellBack: boolean;
}

export interface GlobeSettings {
  atmosphere: boolean;
  lighting: boolean;
  autoRotate: boolean;
  quality: "balanced" | "high";
}

export const DEFAULT_SETTINGS: GlobeSettings = {
  atmosphere: false,
  lighting: false,
  autoRotate: false,
  quality: "balanced",
};
