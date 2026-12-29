"use client";

import { LoaderCircle, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { CHIP_CLASS } from "@/components/geo/panel";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import type { Tour, useViewOptions } from "@/hooks/useViewOptions";
import type { GlobeSettings } from "@/lib/cesium/types";
import { cn } from "@/lib/cn";
import { STYLE_LABELS } from "@/lib/earth/imagery-styles";
import type { EngineStatus, MapStyle } from "@/lib/earth/types";

/** Small colour keys so each map style is recognisable before it loads. */
const SWATCH: Record<MapStyle, string> = {
  satellite: "linear-gradient(135deg,#1d4d7a,#3f7a4a 55%,#c8b17a)",
  streets: "linear-gradient(135deg,#f2efe9 45%,#f7c873 50%,#aad3df 70%)",
  terrain: "linear-gradient(135deg,#8fae84,#cdbb93 55%,#efe9df)",
  topo: "linear-gradient(135deg,#cfe3b4,#e9d9a8 50%,#c49a6c)",
  dark: "linear-gradient(135deg,#0c0f14,#2b323c 60%,#10141a)",
};

export const TERRAIN_TOURS: Tour[] = [
  { name: "Everest", latitude: 27.9881, longitude: 86.925, range: 18_000, heading: 20, pitch: -22 },
  { name: "Grand Canyon", latitude: 36.0998, longitude: -112.1125, range: 14_000, heading: 0, pitch: -30 },
  { name: "Matterhorn", latitude: 45.9763, longitude: 7.6586, range: 10_000, heading: 220, pitch: -20 },
  { name: "Mount Fuji", latitude: 35.3606, longitude: 138.7274, range: 24_000, heading: 290, pitch: -20 },
];

export const CITY_TOURS: Tour[] = [
  { name: "New York", latitude: 40.7075, longitude: -74.0113, range: 1_800, heading: 30, pitch: -32 },
  { name: "London", latitude: 51.5136, longitude: -0.089, range: 1_600, heading: 0, pitch: -35 },
  { name: "Tokyo", latitude: 35.6905, longitude: 139.6995, range: 1_800, heading: 300, pitch: -32 },
];

interface ViewPanelProps {
  open: boolean;
  controls: ReturnType<typeof useViewOptions>;
  settings: GlobeSettings;
  onSettings: (patch: Partial<GlobeSettings>) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

function Status({ status }: { status: EngineStatus["terrain"] }) {
  const text = status.message ?? (status.state === "loading" ? "Loading…" : status.source ? `Source: ${status.source}` : "");
  if (status.state === "off" || !text) return null;
  return (
    <p role="status" className={cn("flex items-start gap-2 px-3 pb-1 text-xs leading-snug", status.state === "error" ? "text-gold-soft" : "text-fog")}>
      {status.state === "loading" && <LoaderCircle aria-hidden="true" className="mt-px size-3.5 shrink-0 animate-spin text-teal-soft" />}
      <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-3 border-t border-white/10 px-1 pb-1 pt-3 text-xs font-medium text-fog">{children}</h3>;
}

function Tours({ label, tours, onPick }: { label: string; tours: Tour[]; onPick: (tour: Tour) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1 pt-1">
      <span className="mr-1 text-xs text-fog">{label}</span>
      {tours.map((tour) => (
        <button key={tour.name} type="button" onClick={() => onPick(tour)} className={CHIP_CLASS}>
          {tour.name}
        </button>
      ))}
    </div>
  );
}

export function ViewPanel({ open, controls, settings, onSettings, returnFocusRef, onClose }: ViewPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const { view, status, update, retry, terrainTour, cityTour, timeOffset, setTimeOffset } = controls;

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panelRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      if (document.activeElement === document.body) returnFocusRef.current?.focus({ preventScroll: true });
    }
  }, [open, returnFocusRef]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const terrainReady = status.terrain.state === "ready";
  const failed = Object.values(status).some((s) => s.state === "error");

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Earth view"
      tabIndex={-1}
      className="glass absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 max-h-[min(60dvh,calc(100dvh-10.5rem))] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-3 outline-none sm:inset-x-auto sm:bottom-auto sm:right-[4.75rem] sm:top-[5.5rem] sm:max-h-[calc(100dvh-12rem)] sm:w-[22rem]"
    >
      <div className="flex items-center justify-between pl-1">
        <h2 className="font-display text-lg font-bold tracking-tight text-mist">Earth view</h2>
        <IconButton label="Close Earth view" hideTooltip onClick={onClose} className="size-10">
          <X className="size-5" />
        </IconButton>
      </div>

      <div role="radiogroup" aria-label="Map style" className="mt-1 grid grid-cols-3 gap-1.5">
        {(Object.keys(STYLE_LABELS) as MapStyle[]).map((style) => (
          <button
            key={style}
            type="button"
            role="radio"
            aria-checked={view.style === style}
            onClick={() => update({ style })}
            className={cn(
              "min-w-0 rounded-xl border p-1.5 text-center text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70",
              view.style === style ? "border-teal/60 bg-teal/15 text-mist" : "border-white/10 bg-white/[0.03] text-fog hover:text-mist",
            )}
          >
            <span aria-hidden="true" className="mb-1.5 block h-9 rounded-lg border border-black/30" style={{ background: SWATCH[style] }} />
            <span className="block truncate">{STYLE_LABELS[style]}</span>
          </button>
        ))}
      </div>
      <div className="pt-1.5">
        <Status status={status.imagery} />
      </div>

      <Heading>Terrain</Heading>
      <Switch label="3D terrain" description="Real elevation: tilt the view to see depth." checked={view.terrain} onChange={(terrain) => update({ terrain })} />
      <Status status={status.terrain} />
      <fieldset disabled={!terrainReady} className="min-w-0 disabled:opacity-40">
        <label className="block px-3 py-2">
          <span className="flex justify-between text-sm text-mist">
            <span>Height exaggeration</span>
            <span className="tabular-nums text-fog">{view.exaggeration.toFixed(2).replace(/0$/, "")}×</span>
          </span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.25}
            value={view.exaggeration}
            onChange={(e) => update({ exaggeration: Number(e.target.value) })}
            className="mt-2 w-full accent-teal"
          />
        </label>
        <div className="px-3 pb-2">
          <p className="mb-1.5 text-sm text-mist">Elevation overlay</p>
          <Segmented
            label="Elevation overlay"
            value={view.overlay}
            options={[
              { value: "none", label: "None" },
              { value: "colors", label: "Colours" },
              { value: "contours", label: "Contours" },
            ] as const}
            onChange={(overlay) => update({ overlay })}
          />
        </div>
      </fieldset>
      <Tours label="Explore relief" tours={TERRAIN_TOURS} onPick={terrainTour} />

      <Heading>Buildings</Heading>
      <Switch label="3D buildings" description="Real footprints and heights, close to the ground." checked={view.buildings} onChange={(buildings) => update({ buildings })} />
      <Status status={status.buildings} />
      <Tours label="Try" tours={CITY_TOURS} onPick={cityTour} />

      <Heading>Sky and light</Heading>
      <Switch label="Day and night" description="Sunlight and shadow, with city lights at night." checked={settings.lighting} onChange={(lighting) => onSettings({ lighting })} />
      {settings.lighting && (
        <label className="block px-3 pb-2">
          <span className="flex justify-between text-sm text-mist">
            <span>Time of day</span>
            <span className="tabular-nums text-fog">{timeOffset === 0 ? "Now" : `${timeOffset > 0 ? "+" : "−"}${Math.abs(timeOffset)} h`}</span>
          </span>
          <input type="range" min={-12} max={12} step={1} value={timeOffset} onChange={(e) => setTimeOffset(Number(e.target.value))} className="mt-2 w-full accent-teal" />
        </label>
      )}
      <Switch label="Atmospheric glow" description="Halo and haze around the planet." checked={settings.atmosphere} onChange={(atmosphere) => onSettings({ atmosphere })} />
      <Switch label="Stars, sun and moon" checked={view.space} onChange={(space) => update({ space })} />

      <Heading>Overlays</Heading>
      <Switch label="Clouds" description="Recent global cloud cover." checked={view.clouds} onChange={(clouds) => update({ clouds })} />
      <Status status={status.clouds} />
      <Switch label="Coordinate grid" description="Latitude and longitude lines; hover for coordinates." checked={view.grid} onChange={(grid) => update({ grid })} />

      {failed && (
        <button
          type="button"
          onClick={retry}
          className="mt-2 inline-flex h-10 items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3.5 text-sm text-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Retry unavailable layers
        </button>
      )}
    </div>
  );
}
