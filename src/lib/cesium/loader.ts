import { globeConfig } from "@/lib/config";
import type { CesiumNamespace } from "./types";

let pending: Promise<CesiumNamespace> | null = null;

function ensureStylesheet() {
  const href = `${globeConfig.cesiumBaseUrl}Widgets/widgets.css`;
  if (document.querySelector(`link[data-cesium-css]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.cesiumCss = "true";
  document.head.appendChild(link);
}

/**
 * Loads the prebuilt CesiumJS runtime on demand (once). Keeping Cesium out of the
 * webpack bundle means: no SSR conflicts, a tiny initial JS payload and nothing
 * heavy parsed until the globe actually needs it.
 */
export function loadCesium(): Promise<CesiumNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("CesiumJS can only be loaded in the browser."));
  }
  if (window.Cesium) return Promise.resolve(window.Cesium);
  if (pending) return pending;

  window.CESIUM_BASE_URL = globeConfig.cesiumBaseUrl;
  ensureStylesheet();

  pending = new Promise<CesiumNamespace>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${globeConfig.cesiumBaseUrl}Cesium.js`;
    script.async = true;
    script.onload = () => {
      if (window.Cesium) resolve(window.Cesium);
      else reject(new Error("CesiumJS loaded but did not initialise."));
    };
    script.onerror = () => {
      pending = null;
      script.remove();
      reject(new Error("Could not load the 3D engine. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });

  return pending;
}
