import type * as CesiumModule from "cesium";
import type { GeoLayers } from "./geo-layers";
import type { CesiumNamespace } from "./types";

/** Latitude/longitude grid with degree labels; spacing follows the zoom level. */
export class Graticule {
  private lines: CesiumModule.GroundPolylinePrimitive | CesiumModule.PolylineCollection | null = null;
  private labels: CesiumModule.LabelCollection | null = null;
  private visible = false;
  private key = "";
  private token = 0;

  constructor(
    private readonly Cesium: CesiumNamespace,
    private readonly viewer: CesiumModule.Viewer,
    private readonly geo: GeoLayers,
  ) {}

  setVisible(on: boolean) {
    this.visible = on;
    this.key = "";
    if (on) this.refresh();
    else this.clear();
  }

  private clear() {
    this.token++;
    if (this.lines) this.viewer.scene.primitives.remove(this.lines);
    if (this.labels) this.viewer.scene.primitives.remove(this.labels);
    this.lines = this.labels = null;
    this.viewer.scene.requestRender();
  }

  refresh() {
    if (!this.visible) return;
    const { Cesium, viewer } = this;
    const h = viewer.camera.positionCartographic.height;
    const step = h > 8_000_000 ? 30 : h > 3_000_000 ? 15 : h > 800_000 ? 5 : h > 200_000 ? 1 : h > 40_000 ? 0.25 : 0.05;
    const canvas = viewer.canvas;
    const centre = viewer.camera.pickEllipsoid(new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const at = centre ? Cesium.Cartographic.fromCartesian(centre) : viewer.camera.positionCartographic;
    const snap = (v: number) => Math.round(v / step) * step;
    const lat = snap(Cesium.Math.toDegrees(at.latitude));
    const lon = snap(Cesium.Math.toDegrees(at.longitude));
    // Coarse grids cover the whole globe; fine ones just the area in view.
    const global = step >= 5;
    // Coarse labels move with the view in bigger jumps, to avoid constant rebuilding.
    const key = global ? `${step}|${lat}|${lon}` : `${step}|${lat}|${lon}`;
    if (key === this.key) return;
    this.key = key;
    void this.build(step, lat, lon, global);
  }

  private async build(step: number, centreLat: number, centreLon: number, global: boolean) {
    const { Cesium, viewer } = this;
    const token = ++this.token;
    const span = step * 10;
    const south = global ? -80 : Math.max(centreLat - span, -85);
    const north = global ? 80 : Math.min(centreLat + span, 85);
    const west = global ? -180 : centreLon - span;
    const east = global ? 180 : centreLon + span;
    const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
    const lines: [number, number][][] = [];
    const sampling = global ? 5 : step;

    for (let lon = Math.ceil(west / step) * step; lon <= (global ? east - step : east); lon += step) {
      const line: [number, number][] = [];
      for (let lat = south; lat <= north + 1e-9; lat += sampling) line.push([wrap(lon), lat]);
      lines.push(line);
    }
    for (let lat = Math.ceil(south / step) * step; lat <= north + 1e-9; lat += step) {
      // Split into quarters so no segment is ambiguous about which way round it goes.
      const quarter = (east - west) / 4;
      for (let q = 0; q < 4; q++) {
        const line: [number, number][] = [];
        const from = west + q * quarter;
        for (let i = 0; i <= 18; i++) {
          let lon = wrap(from + (quarter * i) / 18);
          if (i === 18 && lon === -180) lon = 180;
          line.push([lon, lat]);
        }
        lines.push(line);
      }
    }

    const primitive = await this.geo.buildLines(lines, "#7be8dd", 0.4, 1);
    if (!primitive || token !== this.token || !this.visible) return;

    const labels = new Cesium.LabelCollection({ scene: viewer.scene });
    const add = (lat: number, lon: number, text: string) =>
      labels.add({
        position: Cesium.Cartesian3.fromDegrees(lon, lat),
        text,
        font: "500 12px 'Instrument Sans Variable', system-ui, sans-serif",
        fillColor: Cesium.Color.fromCssColorString("#a9f3ea"),
        outlineColor: Cesium.Color.fromCssColorString("#04080f"),
        outlineWidth: 4,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(4, -8),
        // Hidden behind the globe, but not clipped by it up close.
        disableDepthTestDistance: 2_000_000,
      });
    const digits = step < 0.25 ? 2 : step < 1 ? 2 : 0;
    const count = global ? Math.floor(160 / step / 2) : 4;
    for (let i = -count; i <= count; i++) {
      const lat = centreLat + i * step;
      if (Math.abs(lat) <= 80) add(lat, wrap(centreLon), `${Math.abs(lat).toFixed(digits)}°${lat > 0 ? "N" : lat < 0 ? "S" : ""}`);
      const lon = wrap(centreLon + i * step);
      if (i !== 0 && i * step < 180 && i * step >= -180) add(centreLat, lon, `${Math.abs(lon).toFixed(digits)}°${lon > 0 ? "E" : lon < 0 ? "W" : ""}`);
    }

    // Swap old for new in one go, so the grid never blinks off.
    if (this.lines) viewer.scene.primitives.remove(this.lines);
    if (this.labels) viewer.scene.primitives.remove(this.labels);
    this.lines = viewer.scene.primitives.add(primitive);
    this.labels = viewer.scene.primitives.add(labels);
    viewer.scene.requestRender();
  }
}
