import type * as CesiumModule from "cesium";
import { globeConfig } from "@/lib/config";
import type { EngineStatus } from "@/lib/earth/types";
import type { CesiumNamespace } from "./types";

/** Footprints are only requested this close to the ground (metres above it). */
export const BUILDINGS_ALTITUDE = 4_000;
const HALF_SPAN = 0.0075; // degrees: a box of about 1.6 km

interface Building {
  ring: number[];
  height: number | null;
  base: number;
}

type Report = (status: EngineStatus["buildings"]) => void;

/**
 * 3D buildings from real datasets only:
 *  - Cesium OSM Buildings (global tileset) when an ion token is configured, or
 *  - OpenStreetMap footprints around the view, extruded by their mapped height.
 *    Buildings with no recorded height are drawn as low flat slabs, not guessed.
 */
export class Buildings {
  private enabled = false;
  private useIon = false;
  private terrain = false;
  private exaggeration = 1;
  private tileset: CesiumModule.Cesium3DTileset | null = null;
  private primitive: CesiumModule.Primitive | null = null;
  private key = "";
  private abort: AbortController | null = null;
  private destroyed = false;

  constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
    private readonly report: Report,
  ) {}

  setEnabled(on: boolean, useIon: boolean, terrain: boolean, exaggeration: number) {
    this.enabled = on;
    this.useIon = useIon;
    this.terrain = terrain;
    this.exaggeration = exaggeration;
    this.clear();
    if (!on) return this.report({ state: "off" });
    if (useIon) void this.loadTileset();
    else this.refresh(true);
  }

  setTerrain(on: boolean, exaggeration: number) {
    if (on === this.terrain && exaggeration === this.exaggeration) return;
    this.terrain = on;
    this.exaggeration = exaggeration;
    if (this.enabled && !this.useIon) this.refresh(true);
  }

  private async loadTileset() {
    this.report({ state: "loading" });
    try {
      this.Cesium.Ion.defaultAccessToken = globeConfig.ionToken;
      const tileset = await this.Cesium.createOsmBuildingsAsync();
      if (this.destroyed || !this.enabled || this.tileset) return void tileset.destroy();
      this.tileset = this.viewer.scene.primitives.add(tileset);
      this.report({ state: "ready", message: "Cesium OSM Buildings. Zoom in to a city and tilt the view." });
      this.viewer.scene.requestRender();
    } catch (error) {
      console.warn("[zarth] Cesium OSM Buildings unavailable, using OpenStreetMap footprints", error);
      this.useIon = false;
      this.refresh(true);
    }
  }

  private clear() {
    this.abort?.abort();
    this.key = "";
    if (this.tileset) this.viewer.scene.primitives.remove(this.tileset);
    if (this.primitive) this.viewer.scene.primitives.remove(this.primitive);
    this.tileset = this.primitive = null;
    this.viewer.scene.requestRender();
  }

  /** Loads footprints for the area in view, when the camera is low enough. */
  refresh(force = false) {
    if (!this.enabled || this.useIon || this.destroyed) return;
    const { Cesium, viewer } = this;
    const { camera, canvas, scene } = viewer;
    const ray = camera.getPickRay(new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const hit = ray ? scene.globe.pick(ray, scene) : undefined;
    const ground = Math.max(scene.globe.getHeight(camera.positionCartographic) ?? 0, 0);

    if (!hit || camera.positionCartographic.height - ground > BUILDINGS_ALTITUDE) {
      this.report({ state: "waiting", message: "Zoom in below 4 km over a town or city to load buildings." });
      return;
    }
    const at = Cesium.Cartographic.fromCartesian(hit);
    const grid = (v: number) => Math.round(v / HALF_SPAN) * HALF_SPAN;
    const lon = grid(Cesium.Math.toDegrees(at.longitude));
    const lat = grid(Cesium.Math.toDegrees(at.latitude));
    if (Math.abs(lat) > 84) return;
    const key = `${lon.toFixed(4)},${lat.toFixed(4)}`;
    if (!force && key === this.key) return;
    this.key = key;
    void this.load(lon, lat, key);
  }

  private async load(lon: number, lat: number, key: string) {
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    this.report({ state: "loading" });
    try {
      const bbox = [lon - HALF_SPAN, lat - HALF_SPAN, lon + HALF_SPAN, lat + HALF_SPAN].map((v) => v.toFixed(4)).join(",");
      const res = await fetch(`/api/buildings?bbox=${bbox}`, { signal: abort.signal });
      if (res.status === 429) throw new Error("The building service is busy. Try again in a moment.");
      if (!res.ok) throw new Error("Building data is unavailable right now.");
      const { buildings, truncated } = (await res.json()) as { buildings: Building[]; truncated?: boolean };
      if (abort.signal.aborted) return;
      await this.draw(buildings, abort.signal);
      if (abort.signal.aborted) return;
      const measured = buildings.filter((b) => b.height !== null).length;
      this.report(
        buildings.length
          ? {
              state: "ready",
              message: `${buildings.length.toLocaleString("en-US")}${truncated ? "+" : ""} buildings from OpenStreetMap; ${measured.toLocaleString("en-US")} have a mapped height (others are shown flat).`,
            }
          : { state: "ready", message: "OpenStreetMap has no buildings mapped here." },
      );
    } catch (error) {
      if (abort.signal.aborted) return;
      this.key = "";
      this.report({ state: "error", message: error instanceof Error ? error.message : "Building data is unavailable." });
    }
  }

  private async draw(buildings: Building[], signal: AbortSignal) {
    const { Cesium, viewer } = this;
    let ground: number[] = buildings.map(() => 0);
    if (this.terrain && buildings.length) {
      const points = buildings.map((b) => Cesium.Cartographic.fromDegrees(b.ring[0], b.ring[1]));
      try {
        const sampled = await Cesium.sampleTerrain(viewer.terrainProvider, 13, points);
        ground = sampled.map((p) => (p.height ?? 0) * this.exaggeration);
      } catch {
        /* keep sea level */
      }
    }
    if (signal.aborted || this.destroyed) return;

    const known = Cesium.Color.fromCssColorString("#cfdcea");
    const unknown = Cesium.Color.fromCssColorString("#7f93ab");
    const instances = buildings.map((b, i) => {
      const bottom = ground[i] + b.base;
      return new Cesium.GeometryInstance({
        geometry: new Cesium.PolygonGeometry({
          polygonHierarchy: new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(b.ring)),
          height: bottom,
          extrudedHeight: ground[i] + (b.height ?? 1),
          vertexFormat: Cesium.PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(b.height === null ? unknown : known) },
      });
    });

    const previous = this.primitive;
    this.primitive = instances.length
      ? viewer.scene.primitives.add(
          new Cesium.Primitive({
            geometryInstances: instances,
            appearance: new Cesium.PerInstanceColorAppearance({ translucent: false, closed: true }),
            allowPicking: false,
          }),
        )
      : null;

    // Keep drawing until the new geometry is built, then drop the old set.
    let frames = 0;
    const settle = () => {
      if (this.destroyed || viewer.isDestroyed()) return;
      viewer.scene.requestRender();
      if (this.primitive && !this.primitive.ready && ++frames < 240) return void requestAnimationFrame(settle);
      if (previous) viewer.scene.primitives.remove(previous);
      viewer.scene.requestRender();
    };
    settle();
  }

  destroy() {
    this.destroyed = true;
    this.abort?.abort();
  }
}
