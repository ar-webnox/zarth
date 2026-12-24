"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_SETTINGS, type GlobeSettings } from "@/lib/cesium/types";

const STORAGE_KEY = "zarth:settings:v1";
/** Key used before the ZARTH rebrand; read once so existing users keep their settings. */
const LEGACY_STORAGE_KEY = "meridian:settings:v1";

function sanitise(value: unknown): GlobeSettings {
  const v = (value ?? {}) as Partial<GlobeSettings>;
  return {
    atmosphere: typeof v.atmosphere === "boolean" ? v.atmosphere : DEFAULT_SETTINGS.atmosphere,
    lighting: typeof v.lighting === "boolean" ? v.lighting : DEFAULT_SETTINGS.lighting,
    autoRotate: typeof v.autoRotate === "boolean" ? v.autoRotate : DEFAULT_SETTINGS.autoRotate,
    quality: v.quality === "high" || v.quality === "balanced" ? v.quality : DEFAULT_SETTINGS.quality,
  };
}

/**
 * Globe settings, persisted to localStorage. State starts from the defaults and is
 * hydrated after mount so server and client markup always match.
 */
export function useSettings() {
  const [settings, setSettings] = useState<GlobeSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) setSettings(sanitise(JSON.parse(raw)));
    } catch {
      /* storage unavailable or corrupted – keep defaults */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* private mode / quota – settings simply won't persist */
    }
  }, [settings, hydrated]);

  const update = useCallback((patch: Partial<GlobeSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), []);

  return { settings, update, reset } as const;
}
