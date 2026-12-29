import type * as CesiumModule from "cesium";
import { globeConfig } from "@/lib/config";
import type { GeoItem } from "@/lib/geo/types";
import type { Place, PlaceKind } from "@/lib/geocoding/types";
import type { ViewOptions } from "@/lib/earth/types";
import { EarthEngine } from "./earth-engine";
import { GeoLayers } from "./geo-layers";
import { createBaseImagery, type BaseImagery } from "./imagery";
import { loadCesium } from "./loader";
import type { CesiumNamespace, GlobeSettings, LoadStatus, Telemetry } from "./types";

type Listener = () => void;

const AUTO_ROTATE_RAD_PER_SEC = 0.026;
const AUTO_ROTATE_MIN_ALTITUDE = 1_200_000;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Camera altitude (metres) used per kind of place: default and the range an extent-fit is allowed to use. */
const PLACE_ALTITUDE: Record<PlaceKind, { def: number; min: number; max: number }> = {
  country: { def: 3_500_000, min: 300_000, max: 18_000_000 },
  region: { def: 600_000, min: 60_000, max: 4_000_000 },
  city: { def: 35_000, min: 8_000, max: 150_000 },
  town: { def: 18_000, min: 5_000, max: 80_000 },
  village: { def: 7_000, min: 2_000, max: 30_000 },
  district: { def: 7_000, min: 1_500, max: 30_000 },
  landmark: { def: 1_800, min: 600, max: 15_000 },
  natural: { def: 20_000, min: 3_000, max: 400_000 },
  water: { def: 2_500_000, min: 20_000, max: 12_000_000 },
  mountain: { def: 40_000, min: 8_000, max: 3_500_000 },
  river: { def: 300_000, min: 40_000, max: 5_000_000 },
  lake: { def: 150_000, min: 10_000, max: 1_800_000 },
  island: { def: 200_000, min: 5_000, max: 4_000_000 },
  continent: { def: 9_000_000, min: 4_000_000, max: 20_000_000 },
  address: { def: 900, min: 400, max: 3_000 },
  pin: { def: 25_000, min: 2_000, max: 60_000 },
  place: { def: 25_000, min: 2_000, max: 300_000 },
};

/** Pitches steeper than this (about -77°) count as "top-down". */
const STEEP_PITCH = -1.35;

export interface GlobePick {
  latitude: number;
  longitude: number;
  /** Set when a layer marker (city, mountain, …) was hit. */
  item?: GeoItem;
}

export interface GlobeHover extends GlobePick {
  /** Window coordinates of the pointer. */
  x: number;
  y: number;
}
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
  /** Map styles, terrain, buildings, clouds, grid and sky. */
  readonly engine: EarthEngine;
  private pickHandler: ((pick: GlobePick) => void) | null = null;
  private hoverHandler: ((hover: GlobeHover | null) => void) | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private hoverPosition: { x: number; y: number } | null = null;
  /** Geographic layers: borders, names, markers and highlights. */
  readonly geo: GeoLayers;
  private markerRaf = 0;
  private flightRequest = 0;

  private constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
    imagery: BaseImagery,
    settings: GlobeSettings,
    private readonly onFatalError: (error: Error) => void,
  ) {
    this.settings = settings;
    this.geo = new GeoLayers(Cesium, viewer);
    this.engine = new EarthEngine(Cesium, viewer, this.geo, imagery, {
      onImagery: (imageryLabel, imageryFellBack) => {
        this.snapshot = { ...this.snapshot, imageryLabel, imageryFellBack };
        this.emit();
      },
    });
    this.snapshot = {
      altitude: 0,
      latitude: null,
      longitude: null,
      heading: 0,
      pitch: -90,
      elevation: null,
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
      if (globeConfig.ionToken) Cesium.Ion.defaultAccessToken = globeConfig.ionToken;

      viewer = new Cesium.Viewer(container, {
        baseLayer: imagery.layer,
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

  /** Smoothly flies to a searched place, framing its extent when it has one. */
  flyToPlace(place: Place) {
    if (this.destroyed) return;
    const request = ++this.flightRequest;
    if (!this.engine.terrainOn) return this.flyTo(this.destinationForPlace(place));
    // With real terrain, altitude is measured above the ground at the destination.
    void this.engine.groundHeight(place.latitude, place.longitude).then((ground) => {
      if (this.destroyed || request !== this.flightRequest) return;
      this.flyTo(this.destinationForPlace(place), ground);
    });
  }

  private flyTo(target: CesiumModule.Cartesian3, ground = 0) {
    const { Cesium, viewer } = this;
    const { camera } = viewer;
    const carto = Cesium.Cartographic.fromCartesian(target);
    const destination = Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, carto.height + ground);
    const angle = Cesium.Cartesian3.angleBetween(camera.positionWC, destination);
    const fromH = camera.positionCartographic.height;
    const duration = clamp(1.8 + angle * 2.4 + Math.abs(Math.log10(carto.height / Math.max(fromH, 1))) * 0.5, 2, 6);

    this.flying = true;
    this.cancelZoom();
    camera.cancelFlight();
    camera.flyTo({
      destination,
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      duration,
      easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
      complete: () => {
        this.flying = false;
      },
      cancel: () => {
        this.flying = false;
      },
    });
  }

  /** Flies to an oblique view of a point, for looking at relief and buildings. */
  lookAt(latitude: number, longitude: number, range: number, headingDegrees = 0, pitchDegrees = -28) {
    const request = ++this.flightRequest;
    void this.engine.groundHeight(latitude, longitude).then((ground) => {
      if (this.destroyed || request !== this.flightRequest) return;
      const { Cesium, viewer } = this;
      this.flying = true;
      this.cancelZoom();
      viewer.camera.cancelFlight();
      viewer.camera.flyToBoundingSphere(
        new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(longitude, latitude, ground), 0),
        {
          offset: new Cesium.HeadingPitchRange(Cesium.Math.toRadians(headingDegrees), Cesium.Math.toRadians(pitchDegrees), range),
          duration: 3.5,
          complete: () => {
            this.flying = false;
          },
          cancel: () => {
            this.flying = false;
          },
        },
      );
    });
  }

  applyView(view: ViewOptions) {
    this.engine.apply(view);
  }

  /** Shows (or clears) the highlighted location marker. */
  setMarker(marker: { latitude: number; longitude: number; label?: string; pin?: boolean } | null) {
    if (this.destroyed || this.viewer.isDestroyed()) return;
    const { Cesium, viewer } = this;
    viewer.entities.removeAll();
    if (marker) {
      const position = Cesium.Cartesian3.fromDegrees(marker.longitude, marker.latitude);
      const gold = Cesium.Color.fromCssColorString("#d6b25e");
      const teal = Cesium.Color.fromCssColorString("#2fd3c3");
      viewer.entities.add({
        position,
        point: {
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          pixelSize: 30,
          color: (marker.pin ? gold : teal).withAlpha(0.22),
          outlineColor: (marker.pin ? gold : teal).withAlpha(0.55),
          outlineWidth: 1.5,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
      viewer.entities.add({
        position,
        point: {
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          pixelSize: 11,
          color: gold,
          outlineColor: Cesium.Color.fromCssColorString("#07111f"),
          outlineWidth: 2.5,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: marker.label
          ? {
              heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
              text: marker.label.length > 34 ? `${marker.label.slice(0, 33)}…` : marker.label,
              font: "600 15px 'Instrument Sans Variable', system-ui, sans-serif",
              fillColor: Cesium.Color.fromCssColorString("#e7eef7"),
              outlineColor: Cesium.Color.fromCssColorString("#04080f"),
              outlineWidth: 4,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              pixelOffset: new Cesium.Cartesian2(0, -18),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            }
          : undefined,
      });
    }
    // Entities are drawn on the frame after they are created; request two renders.
    cancelAnimationFrame(this.markerRaf);
    viewer.scene.requestRender();
    this.markerRaf = requestAnimationFrame(() => {
      if (!this.destroyed && !viewer.isDestroyed()) viewer.scene.requestRender();
    });
  }

  /** Registers the callback for clicks/taps on the globe surface (pass null to disable). */
  setPickHandler(handler: ((pick: GlobePick) => void) | null) {
    this.pickHandler = handler;
  }

  setHoverHandler(handler: ((hover: GlobeHover | null) => void) | null) {
    this.hoverHandler = handler;
    if (!handler && this.hoverTimer) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  private surfacePoint(position: CesiumModule.Cartesian2): { latitude: number; longitude: number } | null {
    const { Cesium, viewer } = this;
    const ray = viewer.camera.getPickRay(position);
    const hit = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
    if (!hit) return null;
    const c = Cesium.Cartographic.fromCartesian(hit);
    return { latitude: Cesium.Math.toDegrees(c.latitude), longitude: Cesium.Math.toDegrees(c.longitude) };
  }

  /** Flies to a bare coordinate at the given altitude. */
  flyToCoordinate(latitude: number, longitude: number, altitude: number) {
    this.flyToPlace({
      id: "coordinate",
      name: "",
      subtitle: "",
      kind: "place",
      latitude,
      longitude,
      altitude,
      source: "globe",
    });
  }

  /** Toggles between a top-down view and a 45° tilted view of the point at the screen centre. */
  toggleTilt() {
    const nextPitch = this.viewer.camera.pitch < STEEP_PITCH ? this.Cesium.Math.toRadians(-45) : -Math.PI / 2;
    this.reorient(0, nextPitch, 1.1);
  }

  /** Rotates the view around the point at the screen centre by `degrees` (positive = clockwise). */
  rotateBy(degrees: number) {
    this.reorient(this.Cesium.Math.toRadians(degrees), undefined, 0.6);
  }

  private reorient(headingDelta: number, pitch: number | undefined, duration: number) {
    if (this.destroyed) return;
    const { Cesium, viewer } = this;
    const { camera, canvas, scene } = viewer;
    const centre = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    const ray = camera.getPickRay(centre);
    const target = (ray && scene.globe.pick(ray, scene)) ?? camera.pickEllipsoid(centre, scene.globe.ellipsoid);
    if (!target) return;
    const range = Cesium.Cartesian3.distance(camera.positionWC, target);
    this.flying = true;
    this.cancelZoom();
    camera.flyToBoundingSphere(new Cesium.BoundingSphere(target, 0), {
      offset: new Cesium.HeadingPitchRange(camera.heading + headingDelta, pitch ?? camera.pitch, range),
      duration,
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
    if (force || prev.lighting !== next.lighting) this.engine.setLighting(next.lighting);
    if (force || prev.quality !== next.quality) this.setQuality(next.quality);
    this.setAutoRotate(next.autoRotate);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.rotateRaf);
    cancelAnimationFrame(this.zoomRaf);
    cancelAnimationFrame(this.resizeRaf);
    cancelAnimationFrame(this.markerRaf);
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.engine.destroy();
    this.geo.destroy();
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
    const { scene, camera } = viewer;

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
    const handler = viewer.cesiumWidget.screenSpaceEventHandler;
    handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    // A click (not a drag) on the globe reports the surface point under the pointer.
    handler.setInputAction((movement: { position: CesiumModule.Cartesian2 }) => {
      if (!this.pickHandler) return;
      const item = this.geo.itemAt(movement.position);
      if (item) return this.pickHandler({ latitude: item.latitude, longitude: item.longitude, item });
      const point = this.surfacePoint(movement.position);
      if (point) this.pickHandler(point);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    // Hover (mouse only), throttled: picking costs a render pass.
    handler.setInputAction((movement: { endPosition: CesiumModule.Cartesian2 }) => {
      if (!this.hoverHandler) return;
      this.hoverPosition = { x: movement.endPosition.x, y: movement.endPosition.y };
      if (this.hoverTimer) return;
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = null;
        const at = this.hoverPosition;
        if (this.destroyed || !at || !this.hoverHandler) return;
        if (this.pointerDown) return this.hoverHandler(null);
        const position = new Cesium.Cartesian2(at.x, at.y);
        const item = this.geo.itemAt(position);
        const point = this.surfacePoint(position);
        this.hoverHandler(point ? { ...point, item, x: at.x, y: at.y } : null);
      }, 60);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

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
    const onPointerLeave = () => this.hoverHandler?.(null);
    canvas.addEventListener("pointerleave", onPointerLeave);
    this.disposers.push(() => canvas.removeEventListener("pointerleave", onPointerLeave));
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

  private destinationForPlace(place: Place): CesiumModule.Cartesian3 {
    const { Cesium, viewer } = this;
    const range = PLACE_ALTITUDE[place.kind];
    let latitude = place.latitude;
    let longitude = place.longitude;
    let height = place.altitude ?? range.def;

    if (place.extent && place.altitude === undefined) {
      const [w, s, e, n] = place.extent;
      const rect = Cesium.Rectangle.fromDegrees(w, s, e, n);
      // Breathing room around the area so it is not edge to edge.
      const pad = 0.12;
      const lonSpan = rect.east >= rect.west ? rect.east - rect.west : rect.east + 2 * Math.PI - rect.west;
      const padded = new Cesium.Rectangle(
        rect.west - lonSpan * pad,
        Math.max(rect.south - (rect.north - rect.south) * pad, -Math.PI / 2),
        rect.east + lonSpan * pad,
        Math.min(rect.north + (rect.north - rect.south) * pad, Math.PI / 2),
      );
      const fit = viewer.camera.getRectangleCameraCoordinates(padded);
      height = Cesium.Cartographic.fromCartesian(fit).height;
      if (place.kind === "country" || place.kind === "region" || place.kind === "water") {
        const centre = Cesium.Rectangle.center(rect);
        latitude = Cesium.Math.toDegrees(centre.latitude);
        longitude = Cesium.Math.toDegrees(centre.longitude);
      }
    }

    return Cesium.Cartesian3.fromDegrees(longitude, latitude, clamp(height, range.min, range.max));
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
    const pitch = Cesium.Math.toDegrees(camera.pitch);
    const centre = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    // With terrain on, read the point actually seen at the centre, not the sea-level one behind it.
    const ray = this.engine.terrainOn ? camera.getPickRay(centre) : undefined;
    const surface = (ray && scene.globe.pick(ray, scene)) ?? camera.pickEllipsoid(centre, scene.globe.ellipsoid);

    let latitude: number | null = null;
    let longitude: number | null = null;
    if (surface) {
      const c = Cesium.Cartographic.fromCartesian(surface);
      latitude = Cesium.Math.toDegrees(c.latitude);
      longitude = Cesium.Math.toDegrees(c.longitude);
    }

    // Ground elevation under the screen centre, from the loaded terrain tiles.
    let elevation: number | null = null;
    if (this.engine.terrainOn && surface) {
      const h = scene.globe.getHeight(Cesium.Cartographic.fromCartesian(surface));
      if (h !== undefined) elevation = Math.round(h / (scene.verticalExaggeration || 1));
    }

    const prev = this.snapshot;
    const normalisedHeading = ((heading % 360) + 360) % 360;
    if (
      Math.abs(prev.altitude - altitude) < 1 &&
      prev.latitude === latitude &&
      prev.longitude === longitude &&
      Math.abs(prev.heading - normalisedHeading) < 0.05 &&
      Math.abs(prev.pitch - pitch) < 0.2 &&
      prev.elevation === elevation
    ) {
      return;
    }

    this.snapshot = { ...prev, altitude, latitude, longitude, heading: normalisedHeading, pitch, elevation };
    this.engine.onCamera();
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
