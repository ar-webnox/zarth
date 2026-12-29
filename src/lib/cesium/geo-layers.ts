import type * as CesiumModule from "cesium";
import type { Countries, GeoItem, ItemLayer, PolygonRings } from "@/lib/geo/types";
import type { CesiumNamespace } from "./types";

/** Marker and line colours per layer (also used by the Layers panel swatches). */
export const LAYER_COLORS: Record<ItemLayer, string> = {
  capitals: "#f6d986",
  cities: "#e7eef7",
  landmarks: "#ff9f7a",
  mountains: "#c9a27e",
  rivers: "#63b7ff",
  lakes: "#5fe3f0",
  islands: "#8fe388",
  regions: "#d9b8ff",
  waters: "#9fd8ff",
};

const FONT = "'Instrument Sans Variable', system-ui, sans-serif";

interface Marker {
  id: string;
  /** Height the marker is currently drawn at (terrain). */
  height: number;
  position: CesiumModule.Cartesian3;
  unit: CesiumModule.Cartesian3;
  rank: number;
  chars: number;
  point?: CesiumModule.PointPrimitive;
  label?: CesiumModule.Label;
}

interface Group {
  points: CesiumModule.PointPrimitiveCollection;
  labels: CesiumModule.LabelCollection;
  markers: Marker[];
  lines?: CesiumModule.GroundPolylinePrimitive | CesiumModule.PolylineCollection;
}

/** Highest rank still shown at a camera altitude (metres). -1 hides the layer. */
function maxRank(layer: ItemLayer | "countries", h: number): number {
  const pick = (steps: [number, number][], rest: number) => steps.find(([above]) => h > above)?.[1] ?? rest;
  switch (layer) {
    case "countries":
      return h < 150_000 ? -1 : pick([[12_000_000, 2], [6_000_000, 3], [2_500_000, 4], [1_000_000, 6]], 20);
    case "capitals":
    case "cities":
      return pick([[9_000_000, 0], [3_500_000, 1], [1_200_000, 2]], 9);
    case "mountains":
      return pick([[9_000_000, 1], [4_000_000, 2], [1_800_000, 3], [600_000, 5]], 20);
    case "rivers":
    case "lakes":
      return pick([[9_000_000, 1], [4_000_000, 2], [1_800_000, 3]], 20);
    case "islands":
      return pick([[9_000_000, 1], [3_000_000, 2]], 20);
    case "regions":
      return pick([[9_000_000, 1], [4_000_000, 2], [1_800_000, 3]], 20);
    case "waters":
      return pick([[8_000_000, 0], [4_000_000, 1], [1_500_000, 2]], 20);
    case "landmarks":
      return 20;
  }
}

/** Removes artificial edges along the antimeridian and the south pole from a border ring. */
function borderRuns(ring: [number, number][]): [number, number][][] {
  const artificial = (a: [number, number], b: [number, number]) =>
    (Math.abs(a[0]) >= 179.98 && Math.abs(b[0]) >= 179.98) || (a[1] <= -89.9 && b[1] <= -89.9);
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    if (i > 0 && artificial(ring[i - 1], ring[i])) {
      if (run.length > 1) runs.push(run);
      run = [];
    }
    run.push(ring[i]);
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/**
 * Everything geographic drawn on the globe: borders, country names, category markers,
 * river/lake lines and hover/selection highlights. Markers are thinned by altitude,
 * horizon and on-screen overlap so the globe stays legible.
 */
export class GeoLayers {
  private groups = new Map<ItemLayer | "focus", Group>();
  private items = new Map<string, GeoItem>();
  private countryNames: { collection: CesiumModule.LabelCollection; markers: Marker[] } | null = null;
  private borders: CesiumModule.GroundPolylinePrimitive | CesiumModule.PolylineCollection | null = null;
  private highlights: Record<"hover" | "selected", CesiumModule.CustomDataSource>;
  private dirty = true;
  private lastCamera: CesiumModule.Cartesian3;
  private removePreRender: () => void;
  private destroyed = false;
  private bordersWanted = false;
  private borderData: Countries | null = null;
  private borderDark = false;
  private borderBuild = 0;
  private elevated = false;

  constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
  ) {
    this.highlights = {
      selected: new Cesium.CustomDataSource("zarth-selected"),
      hover: new Cesium.CustomDataSource("zarth-hover"),
    };
    void viewer.dataSources.add(this.highlights.selected);
    void viewer.dataSources.add(this.highlights.hover);
    this.lastCamera = new Cesium.Cartesian3();
    this.removePreRender = viewer.scene.preRender.addEventListener(() => this.updateVisibility());
  }

  private invalidate() {
    this.dirty = true;
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
  }

  /* ───────────── lines ───────────── */

  async buildLines(lines: [number, number][][], color: string, alpha: number, width: number) {
    const { Cesium, viewer } = this;
    const tint = Cesium.Color.fromCssColorString(color).withAlpha(alpha);
    const positions = (line: [number, number][]) => Cesium.Cartesian3.fromDegreesArray(line.flat());

    if (Cesium.GroundPolylinePrimitive.isSupported(viewer.scene)) {
      await Cesium.GroundPolylinePrimitive.initializeTerrainHeights();
      if (this.destroyed) return null;
      return new Cesium.GroundPolylinePrimitive({
        geometryInstances: lines.map(
          (line) =>
            new Cesium.GeometryInstance({
              geometry: new Cesium.GroundPolylineGeometry({ positions: positions(line), width, arcType: Cesium.ArcType.RHUMB }),
              attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(tint) },
            }),
        ),
        appearance: new Cesium.PolylineColorAppearance(),
        allowPicking: false,
      });
    }
    const collection = new Cesium.PolylineCollection();
    const material = Cesium.Material.fromType("Color", { color: tint });
    for (const line of lines) collection.add({ positions: positions(line), width, material });
    return collection;
  }

  /** Dark borders for light map styles, light borders otherwise. */
  setBorderTone(dark: boolean) {
    if (dark === this.borderDark) return;
    this.borderDark = dark;
    if (this.borders) this.viewer.scene.primitives.remove(this.borders);
    this.borders = null;
    if (this.borderData) void this.setBorders(this.bordersWanted ? this.borderData : null);
  }

  /** With terrain on, markers sit on the ground instead of at sea level. */
  setElevated(on: boolean) {
    if (on === this.elevated) return;
    this.elevated = on;
    for (const group of this.groups.values()) {
      for (const marker of group.markers) this.moveMarker(marker, 0);
    }
    this.invalidate();
  }

  private moveMarker(marker: Marker, height: number) {
    if (Math.abs(marker.height - height) < 20) return;
    marker.height = height;
    const c = this.Cesium.Cartographic.fromCartesian(marker.position);
    this.Cesium.Cartesian3.fromRadians(c.longitude, c.latitude, height, undefined, marker.position);
    if (marker.point) marker.point.position = marker.position;
    if (marker.label) marker.label.position = marker.position;
  }

  async setBorders(countries: Countries | null) {
    this.bordersWanted = Boolean(countries);
    if (countries) this.borderData = countries;
    const build = ++this.borderBuild;
    if (this.borders) {
      this.borders.show = this.bordersWanted;
      return this.invalidate();
    }
    if (!countries) return;
    const lines = countries.shapes.flatMap((c) => c.polygons.flatMap((poly) => poly.flatMap(borderRuns)));
    const primitive = await this.buildLines(lines, this.borderDark ? "#13263f" : "#e7eef7", this.borderDark ? 0.7 : 0.5, 1.2);
    if (!primitive || this.destroyed || this.borders || build !== this.borderBuild) return;
    this.borders = this.viewer.scene.primitives.add(primitive);
    if (this.borders) this.borders.show = this.bordersWanted;
    this.invalidate();
  }

  /* ───────────── country names ───────────── */

  setCountryNames(countries: Countries | null) {
    const { Cesium, viewer } = this;
    if (this.countryNames) {
      this.countryNames.collection.show = Boolean(countries);
      return this.invalidate();
    }
    if (!countries) return;
    const collection = viewer.scene.primitives.add(new Cesium.LabelCollection({ scene: viewer.scene }));
    const markers = countries.shapes
      .map((shape) => {
        const [lat, lon] = shape.label;
        const position = Cesium.Cartesian3.fromDegrees(lon, lat);
        const label = collection.add({
          position,
          text: shape.name,
          font: `600 14px ${FONT}`,
          fillColor: Cesium.Color.fromCssColorString("#f3f7fc"),
          outlineColor: Cesium.Color.fromCssColorString("#04080f"),
          outlineWidth: 4,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          show: false,
        });
        return { id: `country:${shape.id}`, height: 0, position, unit: Cesium.Cartesian3.normalize(position, new Cesium.Cartesian3()), rank: shape.labelRank, chars: shape.name.length, label };
      })
      .sort((a, b) => a.rank - b.rank);
    this.countryNames = { collection, markers };
    this.invalidate();
  }

  /* ───────────── category layers ───────────── */

  /** Temporary markers for whatever is being explored (e.g. a country's cities). */
  setFocus(items: GeoItem[] | null) {
    return this.setLayer("focus", items);
  }

  async setLayer(layer: ItemLayer | "focus", items: GeoItem[] | null) {
    const { Cesium, viewer } = this;
    // A new focus set replaces the previous one.
    if (layer === "focus" && items && this.groups.has("focus")) await this.setLayer("focus", null);
    const existing = this.groups.get(layer);
    if (!items) {
      if (!existing) return;
      viewer.scene.primitives.remove(existing.points);
      viewer.scene.primitives.remove(existing.labels);
      if (existing.lines) viewer.scene.primitives.remove(existing.lines);
      this.groups.delete(layer);
      return this.invalidate();
    }
    if (existing) return;

    const outline = Cesium.Color.fromCssColorString("#07111f");
    const group: Group = {
      points: viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection()),
      labels: viewer.scene.primitives.add(new Cesium.LabelCollection({ scene: viewer.scene })),
      markers: [],
    };
    this.groups.set(layer, group);

    for (const item of items) {
      const isWater = item.layer === "waters";
      const color = Cesium.Color.fromCssColorString(LAYER_COLORS[item.layer]);
      this.items.set(item.id, item);
      const position = Cesium.Cartesian3.fromDegrees(item.longitude, item.latitude);
      const id = `geo:${item.id}`;
      const point = isWater
        ? undefined
        : group.points.add({
            id,
            position,
            color,
            outlineColor: outline,
            outlineWidth: 2,
            pixelSize: item.layer === "capitals" || item.layer === "landmarks" ? 10 : 8,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            show: false,
          });
      const label = group.labels.add({
        id,
        position,
        text: item.name,
        font: `${isWater ? "italic 500" : "500"} 13px ${FONT}`,
        fillColor: isWater ? color : Cesium.Color.fromCssColorString("#e7eef7"),
        outlineColor: outline,
        outlineWidth: 4,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: isWater ? Cesium.HorizontalOrigin.CENTER : Cesium.HorizontalOrigin.LEFT,
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        pixelOffset: new Cesium.Cartesian2(isWater ? 0 : 9, 0),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        show: false,
      });
      group.markers.push({ id, height: 0, position, unit: Cesium.Cartesian3.normalize(position, new Cesium.Cartesian3()), rank: item.rank, chars: item.name.length, point, label });
    }
    group.markers.sort((a, b) => a.rank - b.rank);
    this.invalidate();

    if (layer === "rivers" || layer === "lakes") {
      const lines = items.flatMap((i) => i.lines ?? []).filter((l) => l.length > 1);
      const primitive = await this.buildLines(lines, LAYER_COLORS[layer], 0.85, 1.6);
      if (!primitive || this.destroyed || this.groups.get(layer) !== group) return;
      group.lines = viewer.scene.primitives.add(primitive);
      this.invalidate();
    }
  }

  /* ───────────── visibility ───────────── */

  private updateVisibility() {
    const { Cesium, viewer } = this;
    const { camera, scene } = viewer;
    if (!this.dirty && Cesium.Cartesian3.equalsEpsilon(camera.positionWC, this.lastCamera, 0, 1)) return;
    this.dirty = false;
    Cesium.Cartesian3.clone(camera.positionWC, this.lastCamera);

    const height = camera.positionCartographic.height;
    const horizon = 6_371_000 / (6_371_000 + Math.max(height, 1));
    const eye = Cesium.Cartesian3.normalize(camera.positionWC, new Cesium.Cartesian3());
    const taken = new Set<string>();
    const dots = new Set<string>();
    const screen = new Cesium.Cartesian2();

    /** Claims the screen cells a label would cover; false if something is already there. */
    const claim = (marker: Marker, centred: boolean) => {
      const at = Cesium.SceneTransforms.worldToWindowCoordinates(scene, marker.position, screen);
      if (!at) return false;
      const width = marker.chars * 7.2 + 10;
      const left = centred ? at.x - width / 2 : at.x + 6;
      const row = Math.round(at.y / 18);
      const cells: string[] = [];
      for (let col = Math.floor(left / 24); col <= Math.floor((left + width) / 24); col++) cells.push(`${col}:${row}`);
      if (cells.some((c) => taken.has(c))) return false;
      cells.forEach((c) => taken.add(c));
      return true;
    };

    /** Keeps dots from piling on top of each other. */
    const roomForDot = (marker: Marker) => {
      const at = Cesium.SceneTransforms.worldToWindowCoordinates(scene, marker.position, screen);
      if (!at) return false;
      const key = `${Math.round(at.x / 18)}:${Math.round(at.y / 18)}`;
      if (dots.has(key)) return false;
      dots.add(key);
      return true;
    };

    const place = (markers: Marker[], limit: number, centred: boolean) => {
      for (const marker of markers) {
        let visible = marker.rank <= limit && Cesium.Cartesian3.dot(marker.unit, eye) > horizon + 0.01;
        if (visible && this.elevated && marker.point) {
          const ground = scene.globe.getHeight(Cesium.Cartographic.fromCartesian(marker.position));
          if (ground !== undefined) this.moveMarker(marker, Math.max(ground, 0));
        }
        if (visible && marker.point) visible = roomForDot(marker);
        if (marker.point) marker.point.show = visible;
        if (marker.label) marker.label.show = visible && claim(marker, centred);
      }
    };

    if (this.countryNames?.collection.show) place(this.countryNames.markers, maxRank("countries", height), true);
    const focus = this.groups.get("focus");
    if (focus) place(focus.markers, 99, false);
    const priority: ItemLayer[] = ["capitals", "landmarks", "cities", "mountains", "waters", "lakes", "rivers", "islands", "regions"];
    for (const layer of priority) {
      const group = this.groups.get(layer);
      if (group) place(group.markers, maxRank(layer, height), layer === "waters");
    }
  }

  /* ───────────── picking ───────────── */

  /** The layer item whose marker or label is under a window position. */
  itemAt(position: CesiumModule.Cartesian2): GeoItem | undefined {
    const picked = this.viewer.scene.pick(position) as { id?: unknown } | undefined;
    const id = picked?.id;
    return typeof id === "string" && id.startsWith("geo:") ? this.items.get(id.slice(4)) : undefined;
  }

  /* ───────────── highlights ───────────── */

  highlightArea(slot: "hover" | "selected", polygons: PolygonRings[] | null) {
    const { Cesium } = this;
    const source = this.highlights[slot];
    source.entities.removeAll();
    if (polygons) {
      const color = Cesium.Color.fromCssColorString(slot === "selected" ? "#2fd3c3" : "#e7eef7");
      const toPositions = (ring: [number, number][]) => Cesium.Cartesian3.fromDegreesArray(ring.flat());
      source.entities.suspendEvents();
      for (const [outer, ...holes] of polygons) {
        const lats = outer.map((p) => p[1]);
        const lons = outer.map((p) => p[0]);
        // Polar caps and globe-spanning rings cannot be filled reliably: outline only.
        const fillable = outer.length >= 4 && Math.min(...lats) > -84 && Math.max(...lons) - Math.min(...lons) < 180;
        if (fillable) {
          source.entities.add({
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(
                toPositions(outer),
                holes.map((h) => new Cesium.PolygonHierarchy(toPositions(h))),
              ),
              material: color.withAlpha(slot === "selected" ? 0.22 : 0.14),
              arcType: Cesium.ArcType.RHUMB,
            },
          });
        }
        if (slot === "selected") {
          for (const run of borderRuns(outer)) {
            source.entities.add({
              polyline: { positions: toPositions(run), width: 3, clampToGround: true, arcType: Cesium.ArcType.RHUMB, material: Cesium.Color.fromCssColorString("#ecd596") },
            });
          }
        }
      }
      source.entities.resumeEvents();
    }
    this.requestSettledRender();
  }

  highlightLines(lines: [number, number][][] | null) {
    const { Cesium } = this;
    const source = this.highlights.selected;
    source.entities.removeAll();
    for (const line of lines ?? []) {
      if (line.length < 2) continue;
      source.entities.add({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray(line.flat()),
          width: 4,
          clampToGround: true,
          material: Cesium.Color.fromCssColorString("#ecd596"),
        },
      });
    }
    this.requestSettledRender();
  }

  /** Entity geometry is built off the main thread: render again as it arrives. */
  private requestSettledRender() {
    let frames = 0;
    const tick = () => {
      if (this.destroyed || this.viewer.isDestroyed()) return;
      this.viewer.scene.requestRender();
      if (++frames < 40) requestAnimationFrame(tick);
    };
    tick();
  }

  destroy() {
    this.destroyed = true;
    this.removePreRender();
    this.groups.clear();
    this.items.clear();
    // Primitives and data sources are destroyed together with the viewer.
  }
}
