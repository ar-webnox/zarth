"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GlobeController } from "@/lib/cesium/controller";
import { globeConfig } from "@/lib/config";
import { DEFAULT_VIEW, INITIAL_ENGINE_STATUS, type ViewOptions } from "@/lib/earth/types";

const STORAGE_KEY = "zarth:view:v1";

/** A preset oblique view used by the terrain and building shortcuts. */
export interface Tour {
  name: string;
  latitude: number;
  longitude: number;
  range: number;
  heading: number;
  pitch: number;
}

const initial: ViewOptions = { ...DEFAULT_VIEW, terrain: globeConfig.worldTerrain && Boolean(globeConfig.ionToken) };

function sanitise(stored: Partial<ViewOptions>): ViewOptions {
  const pick = <T,>(value: unknown, allowed: readonly T[], fallback: T) => (allowed.includes(value as T) ? (value as T) : fallback);
  const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
  return {
    style: pick(stored.style, ["satellite", "streets", "terrain", "topo", "dark"] as const, initial.style),
    terrain: bool(stored.terrain, initial.terrain),
    exaggeration: typeof stored.exaggeration === "number" ? Math.min(Math.max(stored.exaggeration, 1), 3) : 1,
    overlay: pick(stored.overlay, ["none", "colors", "contours"] as const, "none"),
    buildings: bool(stored.buildings, false),
    clouds: bool(stored.clouds, false),
    grid: bool(stored.grid, false),
    space: bool(stored.space, true),
  };
}

const idle = () => () => {};
const idleStatus = () => INITIAL_ENGINE_STATUS;

export function useViewOptions(controller: GlobeController | null) {
  const [view, setView] = useState<ViewOptions>(initial);
  const [hydrated, setHydrated] = useState(false);
  const [timeOffset, setTimeOffset] = useState(0);
  const pending = useRef<Tour | null>(null);

  const status = useSyncExternalStore(
    controller ? controller.engine.subscribe : idle,
    controller ? controller.engine.getStatus : idleStatus,
    idleStatus,
  );

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<ViewOptions> | null;
      if (stored) setView(sanitise(stored));
    } catch {
      /* storage unavailable: defaults */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(view));
    } catch {
      /* not persisted */
    }
  }, [view, hydrated]);

  useEffect(() => {
    if (hydrated) controller?.applyView(view);
  }, [controller, view, hydrated]);

  useEffect(() => {
    controller?.engine.setTimeOffset(timeOffset);
  }, [controller, timeOffset]);

  const update = useCallback((patch: Partial<ViewOptions>) => setView((current) => ({ ...current, ...patch })), []);
  const retry = useCallback(() => controller?.engine.retry(), [controller]);

  const go = useCallback(
    (tour: Tour) => controller?.lookAt(tour.latitude, tour.longitude, tour.range, tour.heading, tour.pitch),
    [controller],
  );

  /** Terrain tours need real elevation first, otherwise the camera would sit inside a mountain. */
  const terrainTour = useCallback(
    (tour: Tour) => {
      if (status.terrain.state === "ready") return void go(tour);
      pending.current = tour;
      update({ terrain: true });
      if (status.terrain.state === "error") retry();
    },
    [status.terrain.state, go, update, retry],
  );

  useEffect(() => {
    const tour = pending.current;
    if (!tour || (status.terrain.state !== "ready" && status.terrain.state !== "error")) return;
    pending.current = null;
    if (status.terrain.state === "ready") go(tour);
  }, [status.terrain.state, go]);

  const cityTour = useCallback(
    (tour: Tour) => {
      update({ buildings: true });
      go(tour);
    },
    [go, update],
  );

  return { view, status, update, retry, terrainTour, cityTour, timeOffset, setTimeOffset } as const;
}
