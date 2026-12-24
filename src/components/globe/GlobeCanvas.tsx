"use client";

import { memo, useEffect, useRef, type RefObject } from "react";
import { GlobeController } from "@/lib/cesium/controller";
import type { GlobeSettings, LoadStatus } from "@/lib/cesium/types";

interface GlobeCanvasProps {
  settings: GlobeSettings;
  creditRef: RefObject<HTMLDivElement | null>;
  onStatus: (status: LoadStatus) => void;
  onReady: (controller: GlobeController | null) => void;
  onError: (message: string) => void;
}

/**
 * Hosts the Cesium viewer. The effect below runs once per mount: the controller is
 * created asynchronously and the `cancelled` flag makes React Strict Mode's
 * mount → unmount → mount cycle safe (only the final mount ever builds a viewer).
 */
function GlobeCanvasImpl({ settings, creditRef, onStatus, onReady, onError }: GlobeCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<GlobeController | null>(null);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
    controllerRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    const host = hostRef.current;
    const credits = creditRef.current;
    if (!host || !credits) return;

    let cancelled = false;

    GlobeController.create({
      container: host,
      creditContainer: credits,
      settings: settingsRef.current,
      onStatus,
      onFatalError: (error) => {
        if (!cancelled) onError(error.message);
      },
      isCancelled: () => cancelled,
    })
      .then((controller) => {
        if (!controller) return;
        if (cancelled) {
          controller.destroy();
          return;
        }
        controllerRef.current = controller;
        controller.applySettings(settingsRef.current);
        onReady(controller);
      })
      .catch((error: unknown) => {
        if (!cancelled) onError(error instanceof Error ? error.message : "The globe could not be loaded.");
      });

    return () => {
      cancelled = true;
      controllerRef.current?.destroy();
      controllerRef.current = null;
      onReady(null);
    };
    // The globe must be created exactly once; callbacks and refs passed in are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="absolute inset-0" role="img" aria-label="Interactive 3D globe. Drag to rotate, scroll or pinch to zoom." />;
}

const GlobeCanvas = memo(GlobeCanvasImpl);
export default GlobeCanvas;
