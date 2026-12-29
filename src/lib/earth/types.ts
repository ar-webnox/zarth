export type MapStyle = "satellite" | "streets" | "terrain" | "topo" | "dark";
export type ElevationOverlay = "none" | "colors" | "contours";

/** What the person has chosen in the View panel (persisted). */
export interface ViewOptions {
  style: MapStyle;
  terrain: boolean;
  /** Vertical exaggeration, 1 = true scale. */
  exaggeration: number;
  overlay: ElevationOverlay;
  buildings: boolean;
  clouds: boolean;
  grid: boolean;
  /** Stars, sun and moon. */
  space: boolean;
}

export const DEFAULT_VIEW: ViewOptions = {
  style: "satellite",
  terrain: false,
  exaggeration: 1,
  overlay: "none",
  buildings: false,
  clouds: false,
  grid: false,
  space: true,
};

export type FeatureState = "off" | "loading" | "ready" | "error" | "waiting";

export interface EngineStatus {
  terrain: { state: FeatureState; source?: string; message?: string };
  imagery: { state: FeatureState; message?: string };
  buildings: { state: FeatureState; message?: string };
  clouds: { state: FeatureState; message?: string };
}

export const INITIAL_ENGINE_STATUS: EngineStatus = {
  terrain: { state: "off" },
  imagery: { state: "ready" },
  buildings: { state: "off" },
  clouds: { state: "off" },
};
