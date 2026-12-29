"use client";

import { useSyncExternalStore } from "react";
import type { GlobeController } from "@/lib/cesium/controller";
import type { Telemetry } from "@/lib/cesium/types";

const EMPTY: Telemetry = {
  altitude: 0,
  latitude: null,
  longitude: null,
  heading: 0,
  pitch: -90,
  elevation: null,
  imageryLabel: "",
  imageryFellBack: false,
};

const noopSubscribe = () => () => {};
const getEmpty = () => EMPTY;

/**
 * Subscribes a component to live camera telemetry. Only components that call this
 * re-render as the camera moves – the rest of the tree is untouched.
 */
export function useGlobeSnapshot(controller: GlobeController | null): Telemetry {
  return useSyncExternalStore(
    controller ? controller.subscribe : noopSubscribe,
    controller ? controller.getSnapshot : getEmpty,
    getEmpty,
  );
}
