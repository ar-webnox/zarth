import type * as CesiumModule from "cesium";
import { TILE_STYLES, createNightLightsProvider, createTileProvider, usesIonBuildings } from "@/lib/earth/imagery-styles";
import { createTerrain } from "@/lib/earth/terrain";
import {
  DEFAULT_VIEW,
  INITIAL_ENGINE_STATUS,
  type ElevationOverlay,
  type EngineStatus,
  type MapStyle,
  type ViewOptions,
} from "@/lib/earth/types";
import { Buildings } from "./buildings";
import type { GeoLayers } from "./geo-layers";
import { Graticule } from "./graticule";
import { createBaseImagery, type BaseImagery } from "./imagery";
import type { CesiumNamespace } from "./types";

const FADE_MS = 700;
const FAILURE_WINDOW_MS = 10_000;
const FAILURE_LIMIT = 10;
/** Map styles with light backgrounds need dark borders. */
const LIGHT_STYLES: MapStyle[] = ["streets", "terrain", "topo"];

interface Callbacks {
  onImagery: (label: string, fellBack: boolean) => void;
}

/**
 * Everything that changes what the planet looks like: base map, elevation, buildings,
 * clouds, night lights, the coordinate grid and the sky. Each feature is real data
 * with an explicit status and a fallback when its source is unreachable.
 */
export class EarthEngine {
  private view: ViewOptions = { ...DEFAULT_VIEW };
  private status: EngineStatus = INITIAL_ENGINE_STATUS;
  private listeners = new Set<() => void>();
  private base: CesiumModule.ImageryLayer;
  private baseMode: string;
  private styleToken = 0;
  private terrainToken = 0;
  private cloudToken = 0;
  private failures: number[] = [];
  private unwatch: (() => void) | null = null;
  private clouds: CesiumModule.ImageryLayer | null = null;
  private night: CesiumModule.ImageryLayer | null = null;
  private lighting = false;
  private timeOffset = 0;
  private terrainFailures = 0;
  private cameraTimer: ReturnType<typeof setTimeout> | null = null;
  private fadeRaf = 0;
  private destroyed = false;
  private readonly graticule: Graticule;
  private readonly buildings: Buildings;

  constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
    private readonly geo: GeoLayers,
    initial: BaseImagery,
    private readonly callbacks: Callbacks,
  ) {
    this.base = initial.layer;
    this.baseMode = initial.mode;
    if (initial.mode !== "offline") this.watch(initial.layer.imageryProvider);
    this.graticule = new Graticule(Cesium, viewer, geo);
    this.buildings = new Buildings(Cesium, viewer, (buildings) => this.patch({ buildings }));
  }

  /* ───────────── store ───────────── */

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getStatus = () => this.status;

  private patch(next: Partial<EngineStatus>) {
    this.status = { ...this.status, ...next };
    this.listeners.forEach((l) => l());
  }

  get terrainOn() {
    return this.status.terrain.state === "ready";
  }

  get gridOn() {
    return this.view.grid;
  }

  /* ───────────── apply ───────────── */

  apply(next: ViewOptions) {
    const prev = this.view;
    this.view = next;
    if (prev.style !== next.style) void this.setStyle(next.style);
    if (prev.terrain !== next.terrain) void this.setTerrain(next.terrain);
    if (prev.exaggeration !== next.exaggeration) this.setExaggeration(next.exaggeration);
    if (prev.overlay !== next.overlay) this.setOverlay(next.overlay);
    if (prev.buildings !== next.buildings) this.buildings.setEnabled(next.buildings, usesIonBuildings(), this.terrainOn, next.exaggeration);
    if (prev.clouds !== next.clouds) void this.setClouds(next.clouds);
    if (prev.grid !== next.grid) this.graticule.setVisible(next.grid);
    if (prev.space !== next.space) this.setSpace(next.space);
  }

  /** Re-tries whatever is currently in an error state. */
  retry() {
    if (this.status.terrain.state === "error" && this.view.terrain) void this.setTerrain(true);
    if (this.status.clouds.state === "error" && this.view.clouds) void this.setClouds(true);
    if (this.status.imagery.state === "error") void this.setStyle(this.view.style);
    if (this.status.buildings.state === "error") this.buildings.refresh(true);
  }

  /* ───────────── base map ───────────── */

  private async probe(template: string) {
    const url = template.replace("{z}", "0").replace("{x}", "0").replace("{y}", "0").replace("{s}", "a");
    const res = await fetch(url, { signal: AbortSignal.timeout(7_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  private async setStyle(style: MapStyle) {
    const token = ++this.styleToken;
    const { Cesium, viewer } = this;
    this.patch({ imagery: { state: "loading" } });

    let layer: CesiumModule.ImageryLayer;
    let mode: string = style;
    let label: string;
    let fellBack = false;
    try {
      if (style === "satellite") {
        const imagery = await createBaseImagery(Cesium);
        ({ layer, label, fellBack } = imagery);
        mode = imagery.mode;
      } else {
        await this.probe(TILE_STYLES[style].url);
        layer = new Cesium.ImageryLayer(createTileProvider(Cesium, style));
        label = TILE_STYLES[style].label;
      }
    } catch (error) {
      console.warn(`[zarth] "${style}" map unavailable, using the offline map`, error);
      try {
        ({ layer, label } = await createBaseImagery(Cesium, "offline"));
      } catch {
        if (token === this.styleToken) this.patch({ imagery: { state: "error", message: "This map style could not be loaded." } });
        return;
      }
      mode = "offline";
      fellBack = true;
      if (style === "dark") Object.assign(layer, { brightness: 0.32, saturation: 0.25, contrast: 1.25 });
    }
    if (token !== this.styleToken || this.destroyed) return;

    // Cross-fade: the new map goes on top of the old one, below clouds and night lights.
    const layers = viewer.imageryLayers;
    const previous = this.base;
    layer.alpha = 0;
    layers.add(layer, layers.indexOf(previous) + 1);
    this.base = layer;
    this.baseMode = mode;
    this.unwatch?.();
    this.unwatch = null;
    this.failures = [];
    if (mode !== "offline") this.watch(layer.imageryProvider);
    this.geo.setBorderTone(LIGHT_STYLES.includes(style) && !fellBack);
    if (this.view.overlay === "contours") this.setOverlay("contours");
    this.callbacks.onImagery(label, fellBack);
    this.patch({
      imagery: fellBack ? { state: "ready", message: "That map source is unreachable, so the offline map is shown." } : { state: "ready" },
    });

    const start = performance.now();
    const step = (now: number) => {
      if (this.destroyed || viewer.isDestroyed()) return;
      const t = Math.min((now - start) / FADE_MS, 1);
      // Superseded mid-fade: the newer switch removes this layer in turn.
      if (layers.contains(layer)) layer.alpha = t;
      viewer.scene.requestRender();
      // Give the new tiles a moment to arrive before the old map is dropped.
      if (t < 1 || (!viewer.scene.globe.tilesLoaded && now - start < 3_500)) this.fadeRaf = requestAnimationFrame(step);
      else if (layers.contains(previous)) layers.remove(previous, true);
    };
    this.fadeRaf = requestAnimationFrame(step);
  }

  /** Switches to the bundled offline map if tile requests keep failing. */
  private watch(provider: CesiumModule.ImageryProvider) {
    const remove = provider.errorEvent.addEventListener((error) => {
      error.retry = error.timesRetried < 2;
      const now = performance.now();
      this.failures = this.failures.filter((t) => now - t < FAILURE_WINDOW_MS);
      this.failures.push(now);
      if (this.failures.length >= FAILURE_LIMIT && this.baseMode !== "offline") void this.degrade();
    });
    this.unwatch = remove;
  }

  private async degrade() {
    this.baseMode = "offline";
    this.unwatch?.();
    this.unwatch = null;
    try {
      const fallback = await createBaseImagery(this.Cesium, "offline");
      if (this.destroyed) return;
      const layers = this.viewer.imageryLayers;
      const old = this.base;
      layers.add(fallback.layer, layers.indexOf(old) + 1);
      layers.remove(old, true);
      this.base = fallback.layer;
      this.callbacks.onImagery(fallback.label, true);
      this.viewer.scene.requestRender();
    } catch (error) {
      console.error("[zarth] Offline imagery fallback failed", error);
    }
  }

  /* ───────────── terrain ───────────── */

  private flatten() {
    const { Cesium, viewer } = this;
    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    viewer.scene.globe.depthTestAgainstTerrain = false;
    viewer.scene.globe.material = undefined;
    this.geo.setElevated(false);
  }

  private async setTerrain(on: boolean) {
    const token = ++this.terrainToken;
    const { viewer } = this;
    if (!on) {
      this.flatten();
      this.patch({ terrain: { state: "off" } });
      this.afterTerrainChange();
      return;
    }
    this.patch({ terrain: { state: "loading" } });
    this.terrainFailures = 0;
    try {
      const terrain = await createTerrain(this.Cesium, () => {
        // Several failed tiles mean the source is down: go back to the smooth globe and say so.
        if (++this.terrainFailures !== 4 || token !== this.terrainToken) return;
        this.flatten();
        this.patch({ terrain: { state: "error", message: "Elevation data is unreachable, so the globe is shown flat." } });
        this.afterTerrainChange();
      });
      // Ask for the whole-world tile first, so an unreachable source is reported instead of looking flat.
      await terrain.provider.requestTileGeometry(0, 0, 0);
      if (token !== this.terrainToken || this.destroyed) return;
      if (this.terrainFailures > 0) throw new Error("elevation source unreachable");
      viewer.terrainProvider = terrain.provider;
      viewer.scene.globe.depthTestAgainstTerrain = true;
      this.geo.setElevated(true);
      this.patch({ terrain: { state: "ready", source: terrain.label } });
      this.setOverlay(this.view.overlay);
      this.afterTerrainChange();
    } catch (error) {
      if (token !== this.terrainToken || this.destroyed) return;
      console.warn("[zarth] terrain unavailable", error);
      this.flatten();
      this.patch({ terrain: { state: "error", message: "Elevation data is unreachable, so the globe is shown flat." } });
    }
  }

  private afterTerrainChange() {
    this.buildings.setTerrain(this.terrainOn, this.view.exaggeration);
    this.viewer.scene.requestRender();
  }

  private setExaggeration(value: number) {
    this.viewer.scene.verticalExaggeration = value;
    this.buildings.setTerrain(this.terrainOn, value);
    this.viewer.scene.requestRender();
  }

  private rampImage() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createLinearGradient(0, 0, 256, 0);
    const stops: [number, string][] = [
      [0, "rgba(31,120,180,0.55)"], [0.025, "rgba(56,160,90,0.6)"], [0.11, "rgba(170,200,90,0.6)"],
      [0.23, "rgba(230,190,80,0.62)"], [0.4, "rgba(190,110,55,0.65)"], [0.6, "rgba(145,80,70,0.68)"],
      [0.78, "rgba(140,110,150,0.68)"], [1, "rgba(235,240,255,0.75)"],
    ];
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 1);
    return canvas;
  }

  private contourSpacing() {
    const h = this.viewer.camera.positionCartographic.height;
    return h > 1_500_000 ? 1000 : h > 250_000 ? 500 : h > 40_000 ? 250 : h > 8_000 ? 200 : 50;
  }

  /** Colour-by-height or contour lines, computed by the GPU from the real elevation data. */
  private setOverlay(overlay: ElevationOverlay) {
    const { Cesium, viewer } = this;
    const globe = viewer.scene.globe;
    if (overlay === "none" || !this.terrainOn) globe.material = undefined;
    else if (overlay === "colors") {
      const material = Cesium.Material.fromType("ElevationRamp");
      Object.assign(material.uniforms, { image: this.rampImage(), minimumHeight: -100, maximumHeight: 8800 });
      globe.material = material;
    } else {
      const material = Cesium.Material.fromType("ElevationContour");
      Object.assign(material.uniforms, { spacing: this.contourSpacing(), width: 1.2, color: Cesium.Color.fromCssColorString(LIGHT_STYLES.includes(this.view.style) ? "#8a5a1c" : "#ecd596").withAlpha(0.85) });
      globe.material = material;
    }
    viewer.scene.requestRender();
  }

  /* ───────────── overlays and sky ───────────── */

  private async setClouds(on: boolean) {
    const token = ++this.cloudToken;
    const { Cesium, viewer } = this;
    if (this.clouds) {
      viewer.imageryLayers.remove(this.clouds, true);
      this.clouds = null;
    }
    if (!on) {
      this.patch({ clouds: { state: "off" } });
      viewer.scene.requestRender();
      return;
    }
    this.patch({ clouds: { state: "loading" } });
    try {
      const provider = await Cesium.SingleTileImageryProvider.fromUrl("/api/clouds", {
        credit: "Clouds: contains modified EUMETSAT data (clouds.matteason.co.uk)",
      });
      if (token !== this.cloudToken || this.destroyed) return;
      this.clouds = new Cesium.ImageryLayer(provider);
      viewer.imageryLayers.add(this.clouds);
      this.fadeClouds();
      this.patch({ clouds: { state: "ready", message: "Updated every few hours. Fades out as you zoom in." } });
      viewer.scene.requestRender();
    } catch (error) {
      if (token !== this.cloudToken) return;
      console.warn("[zarth] clouds unavailable", error);
      this.patch({ clouds: { state: "error", message: "Cloud imagery is unavailable right now." } });
    }
  }

  /** Clouds are a coarse global image, so they thin out before they would look like a smear. */
  private fadeClouds() {
    if (!this.clouds) return;
    const h = this.viewer.camera.positionCartographic.height;
    this.clouds.alpha = Math.min(Math.max((h - 250_000) / 2_500_000, 0), 1) * 0.85;
  }

  setLighting(on: boolean) {
    const { Cesium, viewer } = this;
    this.lighting = on;
    const { scene, clock } = viewer;
    scene.globe.enableLighting = on;
    scene.globe.dynamicAtmosphereLighting = on;
    // Keep the real clock running while lit; re-render once a minute to move the sun.
    clock.shouldAnimate = on;
    viewer.scene.maximumRenderTimeChange = on ? 60 : Infinity;
    this.applyTime();
    if (on && !this.night) {
      this.night = new Cesium.ImageryLayer(createNightLightsProvider(Cesium), { dayAlpha: 0, nightAlpha: 1, brightness: 1.5 });
      this.night.imageryProvider.errorEvent.addEventListener((e) => {
        e.retry = false; // lights are optional: fail quietly
      });
      viewer.imageryLayers.add(this.night);
    } else if (!on && this.night) {
      viewer.imageryLayers.remove(this.night, true);
      this.night = null;
    }
    scene.requestRender();
  }

  /** Shows the sun as it would be `hours` from now. */
  setTimeOffset(hours: number) {
    this.timeOffset = hours;
    this.applyTime();
    this.viewer.scene.requestRender();
  }

  private applyTime() {
    const { Cesium, viewer } = this;
    if (!this.lighting) return;
    viewer.clock.currentTime = Cesium.JulianDate.addHours(Cesium.JulianDate.now(), this.timeOffset, new Cesium.JulianDate());
  }

  private setSpace(on: boolean) {
    const { scene } = this.viewer;
    if (scene.skyBox) scene.skyBox.show = on;
    if (scene.sun) scene.sun.show = on;
    if (scene.moon) scene.moon.show = on;
    scene.requestRender();
  }

  /* ───────────── camera-dependent detail ───────────── */

  /** Called (throttled) while the camera moves; heavy work waits until it settles. */
  onCamera() {
    this.fadeClouds();
    if (this.cameraTimer) clearTimeout(this.cameraTimer);
    this.cameraTimer = setTimeout(() => {
      if (this.destroyed || this.viewer.isDestroyed()) return;
      this.graticule.refresh();
      this.buildings.refresh();
      const material = this.viewer.scene.globe.material;
      if (material && this.view.overlay === "contours") {
        const spacing = this.contourSpacing();
        if (material.uniforms.spacing !== spacing) {
          material.uniforms.spacing = spacing;
          this.viewer.scene.requestRender();
        }
      }
    }, 600);
  }

  /** Ground elevation in metres at a point or 0 when terrain is off or slow to answer. */
  async groundHeight(latitude: number, longitude: number): Promise<number> {
    const { Cesium, viewer } = this;
    if (!this.terrainOn) return 0;
    try {
      const sample = Cesium.sampleTerrain(viewer.terrainProvider, 11, [Cesium.Cartographic.fromDegrees(longitude, latitude)]);
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2_500));
      const result = await Promise.race([sample, timeout]);
      return Math.max(result?.[0]?.height ?? 0, 0) * this.view.exaggeration;
    } catch {
      return 0;
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.fadeRaf);
    if (this.cameraTimer) clearTimeout(this.cameraTimer);
    this.unwatch?.();
    this.buildings.destroy();
    this.listeners.clear();
  }
}
