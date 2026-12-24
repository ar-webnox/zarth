import type * as CesiumModule from "cesium";
import { globeConfig } from "@/lib/config";
import { createBaseImagery, type BaseImagery } from "./imagery";
import { loadCesium } from "./loader";
import type { CesiumNamespace, GlobeSettings, LoadStatus, Telemetry } from "./types";

type Listener = () => void;

const AUTO_ROTATE_RAD_PER_SEC = 0.026;
const AUTO_ROTATE_MIN_ALTITUDE = 1_200_000;
const IMAGERY_FAILURE_WINDOW_MS = 10_000;
const IMAGERY_FAILURE_LIMIT = 10;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export interface CreateOptions {
  container: HTMLElement;
  creditContainer: HTMLElement;
  settings: GlobeSettings;
  onStatus: (status: LoadStatus) => void;
  onFatalError: (error: Error) => void;
  isCancelled: () => boolean;
}

/**
 * Owns the Cesium viewer and everything attached to it. React components only talk
 * to this class, which keeps the 3D engine out of React's render cycle: the globe is
 * created exactly once, updated imperatively and fully cleaned up in destroy().
 */
export class GlobeController {
  private snapshot: Telemetry;
  private listeners = new Set<Listener>();
  private disposers: Array<() => void> = [];
  private settings: GlobeSettings;
  private destroyed = false;
  private flying = false;
  private autoRotate = false;
  private pointerDown = false;
  private lastInput = 0;
  private lastFrame = 0;
  private rotateRaf = 0;
  private zoomRaf = 0;
  private telemetryTimer: ReturnType<typeof setTimeout> | null = null;
  private resizeRaf = 0;
  private imagery: BaseImagery;
  private imageryFailures: number[] = [];
  private degrading = false;

  private constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
    imagery: BaseImagery,
    settings: GlobeSettings,
    private readonly onFatalError: (error: Error) => void,
  ) {
    this.imagery = imagery;
    this.settings = settings;
    this.snapshot = {
      altitude: 0,
      latitude: null,
      longitude: null,
      heading: 0,
      imageryLabel: imagery.label,
      imageryFellBack: imagery.fellBack,
    };
  }

  /* ───────────────────────── creation ───────────────────────── */

  static async create(options: CreateOptions): Promise<GlobeController | null> {
    const { container, creditContainer, settings, onStatus, isCancelled } = options;

    onStatus({ phase: "engine", progress: 0.06, message: "Loading the 3D engine" });
    const Cesium = await loadCesium();
    if (isCancelled()) return null;

    onStatus({ phase: "imagery", progress: 0.32, message: "Preparing satellite imagery" });
    const imagery = await createBaseImagery(Cesium);
    if (isCancelled()) return null;

    onStatus({ phase: "scene", progress: 0.52, message: "Building the globe" });

    let viewer: CesiumModule.Viewer;
    try {
      const useTerrain = Boolean(globeConfig.ionToken) && globeConfig.worldTerrain;
      if (globeConfig.ionToken) Cesium.Ion.defaultAccessToken = globeConfig.ionToken;

      viewer = new Cesium.Viewer(container, {
        baseLayer: imagery.layer,
        ...(useTerrain ? { terrain: Cesium.Terrain.fromWorldTerrain() } : {}),
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        vrButton: false,
        infoBox: false,
        selectionIndicator: false,
        scene3DOnly: true,
        orderIndependentTranslucency: false,
        shouldAnimate: false,
        // Render only when something changes – near-zero CPU/GPU use while idle.
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        showRenderLoopErrors: false,
        creditContainer,
        contextOptions: { webgl: { alpha: false, powerPreference: "high-performance" } },
      });
    } catch (error) {
      console.error("[zarth] Could not create the Cesium viewer", error);
      throw new Error(
        "Your browser or device could not start 3D graphics (WebGL). Try updating your browser or enabling hardware acceleration.",
      );
    }

    if (isCancelled()) {
      viewer.destroy();
      return null;
    }

    const controller = new GlobeController(Cesium, viewer, imagery, settings, options.onFatalError);
    controller.configureScene();
    controller.attach(container);
    controller.applySettings(settings, true);
    controller.placeCameraForIntro();
    controller.updateTelemetryNow();

    onStatus({ phase: "tiles", progress: 0.68, message: "Streaming imagery" });
    await controller.waitForInitialTiles((p) =>
      onStatus({ phase: "tiles", progress: 0.68 + p * 0.3, message: "Streaming imagery" }),
    );

    if (isCancelled()) {
      controller.destroy();
      return null;
    }

    onStatus({ phase: "ready", progress: 1, message: "Ready" });
    return controller;
  }

  /* ───────────────────────── store (useSyncExternalStore) ───────────────────────── */

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.listeners.forEach((l) => l());
  }

  /* ───────────────────────── public API ───────────────────────── */

  /** Plays the opening fly-in. Call once the loading screen is leaving. */
  playIntro() {
    this.flyHome(2.8);
  }

  flyHome(duration = 2) {
    const { camera } = this.viewer;
    this.flying = true;
    this.cancelZoom();
    camera.flyTo({
      destination: this.homeDestination(),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      duration,
      easingFunction: this.Cesium.EasingFunction.CUBIC_IN_OUT,
      complete: () => {
        this.flying = false;
      },
      cancel: () => {
        this.flying = false;
      },
    });
  }

  resetNorth() {
    const { camera } = this.viewer;
    this.flying = true;
    this.cancelZoom();
    camera.flyTo({
      destination: camera.positionWC.clone(),
      orientation: { heading: 0, pitch: camera.pitch, roll: 0 },
      duration: 0.8,
      complete: () => {
        this.flying = false;
      },
      cancel: () => {
        this.flying = false;
      },
    });
  }

  zoomIn() {
    this.zoomBy("in");
  }

  zoomOut() {
    this.zoomBy("out");
  }

  applySettings(next: GlobeSettings, force = false) {
    const prev = this.settings;
    this.settings = next;
    if (force || prev.atmosphere !== next.atmosphere) this.setAtmosphere(next.atmosphere);
    if (force || prev.lighting !== next.lighting) this.setLighting(next.lighting);
    if (force || prev.quality !== next.quality) this.setQuality(next.quality);
    this.setAutoRotate(next.autoRotate);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.rotateRaf);
    cancelAnimationFrame(this.zoomRaf);
    cancelAnimationFrame(this.resizeRaf);
    if (this.telemetryTimer) clearTimeout(this.telemetryTimer);
    this.disposers.forEach((dispose) => {
      try {
        dispose();
      } catch {
        /* already gone */
      }
    });
    this.disposers = [];
    this.listeners.clear();
    if (!this.viewer.isDestroyed()) this.viewer.destroy();
  }

  /* ───────────────────────── scene setup ───────────────────────── */

  private configureScene() {
    const { Cesium, viewer } = this;
    const { scene } = viewer;

    scene.backgroundColor = Cesium.Color.fromCssColorString("#03070f");
    scene.globe.baseColor = Cesium.Color.fromCssColorString("#06121f");
    scene.highDynamicRange = false;
    if (scene.skyAtmosphere) scene.skyAtmosphere.saturationShift = 0.08;
    scene.globe.showGroundAtmosphere = true;

    const controller = scene.screenSpaceCameraController;
    controller.minimumZoomDistance = globeConfig.minZoomDistance;
    controller.maximumZoomDistance = globeConfig.maxZoomDistance;
    controller.enableCollisionDetection = true;
    controller.inertiaSpin = 0.92;
    controller.inertiaTranslate = 0.92;
    controller.inertiaZoom = 0.82;

    // Double-click would try to track an entity; there are none in Stage 1.
    viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(
      Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
    );

  }

  private attach(container: HTMLElement) {
    const { viewer } = this;
    const { scene, canvas } = viewer;

    // Keep telemetry (altitude, coordinates, heading) in sync. With request-render mode
    // the last rendered frame is what matters, so a trailing throttle on postRender
    // guarantees the readout settles on the final camera position.
    this.disposers.push(scene.postRender.addEventListener(() => this.scheduleTelemetry()));

    // Fatal rendering problems surface as a proper error screen.
    this.disposers.push(
      scene.renderError.addEventListener((_scene, error) => {
        this.onFatalError(error instanceof Error ? error : new Error(String(error)));
      }),
    );
    const onContextLost = (event: Event) => {
      event.preventDefault();
      this.onFatalError(new Error("The graphics context was lost. Reload to continue."));
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    this.disposers.push(() => canvas.removeEventListener("webglcontextlost", onContextLost));

    // Resize with the container (window resize, fullscreen, rotation, split view…).
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(this.resizeRaf);
      this.resizeRaf = requestAnimationFrame(() => {
        if (this.destroyed || this.viewer.isDestroyed()) return;
        this.viewer.resize();
        this.viewer.scene.requestRender();
      });
    });
    observer.observe(container);
    this.disposers.push(() => observer.disconnect());

    // Pause auto-rotation while the person is interacting.
    const markInput = () => {
      this.lastInput = performance.now();
    };
    const onPointerDown = () => {
      this.pointerDown = true;
      markInput();
    };
    const onPointerUp = () => {
      this.pointerDown = false;
      markInput();
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("wheel", markInput, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    this.disposers.push(() => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("wheel", markInput);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    });

    this.watchImageryHealth(this.imagery);
  }

  /* ───────────────────────── imagery health ───────────────────────── */

  private watchImageryHealth(imagery: BaseImagery) {
    if (imagery.mode === "offline") return;
    const provider = imagery.layer.imageryProvider;
    const remove = provider.errorEvent.addEventListener((error) => {
      // Allow Cesium a couple of retries per tile, then count the failure.
      error.retry = error.timesRetried < 2;
      const now = performance.now();
      this.imageryFailures = this.imageryFailures.filter((t) => now - t < IMAGERY_FAILURE_WINDOW_MS);
      this.imageryFailures.push(now);
      if (this.imageryFailures.length >= IMAGERY_FAILURE_LIMIT) void this.degradeToOfflineImagery();
    });
    this.disposers.push(remove);
  }

  private async degradeToOfflineImagery() {
    if (this.degrading || this.destroyed || this.imagery.mode === "offline") return;
    this.degrading = true;
    try {
      const fallback = await createBaseImagery(this.Cesium, "offline");
      if (this.destroyed || this.viewer.isDestroyed()) return;
      const layers = this.viewer.imageryLayers;
      layers.remove(this.imagery.layer, true);
      layers.add(fallback.layer, 0);
      this.imagery = { ...fallback, fellBack: true };
      this.snapshot = {
        ...this.snapshot,
        imageryLabel: fallback.label,
        imageryFellBack: true,
      };
      this.emit();
      this.viewer.scene.requestRender();
    } catch (error) {
      console.error("[zarth] Offline imagery fallback failed", error);
    } finally {
      this.degrading = false;
    }
  }

  /* ───────────────────────── camera ───────────────────────── */

  private surfaceDistance(): number {
    const { Cesium, viewer } = this;
    const { camera, scene, canvas } = viewer;
    const centre = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    const hit = camera.pickEllipsoid(centre, scene.globe.ellipsoid);
    return hit
      ? Cesium.Cartesian3.distance(camera.positionWC, hit)
      : camera.positionCartographic.height;
  }

  /** Camera height that frames the whole globe comfortably for the current viewport. */
  private homeHeight(): number {
    const { Cesium, viewer } = this;
    const { camera, canvas } = viewer;
    const aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    const frustum = camera.frustum as CesiumModule.PerspectiveFrustum;
    const halfV = (frustum.fovy ?? Cesium.Math.toRadians(60)) / 2;
    const halfH = Math.atan(Math.tan(halfV) * aspect);
    const half = Math.min(halfV, halfH);
    const fill = 0.74; // share of the smaller viewport dimension the globe should span
    const angularRadius = Math.atan(Math.tan(half) * fill);
    const radius = Cesium.Ellipsoid.WGS84.maximumRadius;
    return clamp(radius / Math.sin(angularRadius) - radius, 9_000_000, 45_000_000);
  }

  private homeDestination(heightMultiplier = 1) {
    const { longitude, latitude } = globeConfig.home;
    return this.Cesium.Cartesian3.fromDegrees(longitude, latitude, this.homeHeight() * heightMultiplier);
  }

  private placeCameraForIntro() {
    this.viewer.camera.setView({
      destination: this.homeDestination(2.3),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
    });
  }

  private zoomBy(direction: "in" | "out") {
    if (this.destroyed) return;
    this.cancelZoom();
    const { camera, scene } = this.viewer;
    const distance = this.surfaceDistance();

    let amount: number;
    if (direction === "in") {
      amount = Math.min(distance * 0.45, Math.max(0, distance - globeConfig.minZoomDistance * 2));
    } else {
      amount = Math.min(distance * 0.8, Math.max(0, globeConfig.maxZoomDistance - distance));
      amount = -amount;
    }
    if (Math.abs(amount) < 1) return;

    const duration = 450;
    const start = performance.now();
    let applied = 0;

    const step = (now: number) => {
      if (this.destroyed || this.viewer.isDestroyed()) return;
      const t = clamp((now - start) / duration, 0, 1);
      const target = amount * easeOutCubic(t);
      camera.moveForward(target - applied);
      applied = target;
      scene.requestRender();
      if (t < 1) this.zoomRaf = requestAnimationFrame(step);
    };
    this.zoomRaf = requestAnimationFrame(step);
  }

  private cancelZoom() {
    cancelAnimationFrame(this.zoomRaf);
    this.zoomRaf = 0;
  }

  /* ───────────────────────── settings ───────────────────────── */

  private setAtmosphere(on: boolean) {
    const { scene } = this.viewer;
    if (scene.skyAtmosphere) scene.skyAtmosphere.show = on;
    scene.globe.showGroundAtmosphere = on;
    scene.requestRender();
  }

  private setLighting(on: boolean) {
    const { Cesium, viewer } = this;
    const { scene, clock } = viewer;
    if (on) clock.currentTime = Cesium.JulianDate.now();
    scene.globe.enableLighting = on;
    scene.globe.dynamicAtmosphereLighting = on;
    scene.requestRender();
  }

  private setQuality(quality: GlobeSettings["quality"]) {
    const { viewer } = this;
    const { scene } = viewer;
    const dpr = window.devicePixelRatio || 1;
    const high = quality === "high";
    viewer.useBrowserRecommendedResolution = false;
    viewer.resolutionScale = Math.min(dpr, high ? 2 : 1.5);
    scene.globe.maximumScreenSpaceError = high ? 1.5 : 2.5;
    try {
      scene.msaaSamples = high ? 4 : 1;
    } catch {
      /* MSAA is not available on this device */
    }
    scene.requestRender();
  }

  private setAutoRotate(on: boolean) {
    if (on === this.autoRotate) return;
    this.autoRotate = on;
    cancelAnimationFrame(this.rotateRaf);
    if (!on) return;
    this.lastFrame = performance.now();
    this.rotateRaf = requestAnimationFrame(this.rotateTick);
  }

  private rotateTick = (now: number) => {
    if (this.destroyed || !this.autoRotate || this.viewer.isDestroyed()) return;
    const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;

    const idle = !this.pointerDown && !this.flying && now - this.lastInput > 2500;
    const { camera, scene } = this.viewer;
    const height = camera.positionCartographic.height;

    if (idle && height > AUTO_ROTATE_MIN_ALTITUDE) {
      const speed = AUTO_ROTATE_RAD_PER_SEC * clamp(height / 14_000_000, 0.12, 1);
      camera.rotate(this.Cesium.Cartesian3.UNIT_Z, -speed * dt);
      scene.requestRender();
    }
    this.rotateRaf = requestAnimationFrame(this.rotateTick);
  };

  /* ───────────────────────── telemetry ───────────────────────── */

  private scheduleTelemetry() {
    if (this.telemetryTimer || this.destroyed) return;
    this.telemetryTimer = setTimeout(() => {
      this.telemetryTimer = null;
      this.updateTelemetryNow();
    }, 140);
  }

  private updateTelemetryNow() {
    if (this.destroyed || this.viewer.isDestroyed()) return;
    const { Cesium, viewer } = this;
    const { camera, scene, canvas } = viewer;

    const altitude = camera.positionCartographic.height;
    const heading = Cesium.Math.toDegrees(camera.heading);
    const centre = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    const surface = camera.pickEllipsoid(centre, scene.globe.ellipsoid);

    let latitude: number | null = null;
    let longitude: number | null = null;
    if (surface) {
      const c = Cesium.Cartographic.fromCartesian(surface);
      latitude = Cesium.Math.toDegrees(c.latitude);
      longitude = Cesium.Math.toDegrees(c.longitude);
    }

    const prev = this.snapshot;
    const normalisedHeading = ((heading % 360) + 360) % 360;
    if (
      Math.abs(prev.altitude - altitude) < 1 &&
      prev.latitude === latitude &&
      prev.longitude === longitude &&
      Math.abs(prev.heading - normalisedHeading) < 0.05
    ) {
      return;
    }

    this.snapshot = { ...prev, altitude, latitude, longitude, heading: normalisedHeading };
    this.emit();
  }

  /* ───────────────────────── initial load ───────────────────────── */

  private waitForInitialTiles(onProgress: (progress: number) => void, timeoutMs = 12_000): Promise<void> {
    const { scene } = this.viewer;
    return new Promise<void>((resolve) => {
      const startedAt = performance.now();
      let maxQueued = 0;
      let sawQueue = false;
      let finished = false;
      let removeProgress: () => void = () => {};
      let removePost: () => void = () => {};

      const finish = () => {
        if (finished) return;
        finished = true;
        removeProgress();
        removePost();
        clearTimeout(timer);
        resolve();
      };

      const timer = setTimeout(finish, timeoutMs);

      removeProgress = scene.globe.tileLoadProgressEvent.addEventListener((queued) => {
        if (queued > 0) sawQueue = true;
        maxQueued = Math.max(maxQueued, queued);
        if (maxQueued > 0) onProgress(1 - queued / maxQueued);
      });

      removePost = scene.postRender.addEventListener(() => {
        const elapsed = performance.now() - startedAt;
        if (scene.globe.tilesLoaded && (sawQueue || elapsed > 1500)) finish();
      });

      scene.requestRender();
    });
  }
}
