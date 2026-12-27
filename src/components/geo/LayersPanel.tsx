"use client";

import { LoaderCircle, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { CONTINENT_VIEWS, type LayerState, type LayerStatus } from "@/hooks/useGeoExplorer";
import { LAYER_COLORS } from "@/lib/cesium/geo-layers";
import { cn } from "@/lib/cn";
import type { LayerId } from "@/lib/geo/types";
import { CHIP_CLASS } from "./panel";

const GROUPS: { title: string; layers: { id: LayerId; label: string }[] }[] = [
  {
    title: "Countries",
    layers: [
      { id: "borders", label: "Borders" },
      { id: "labels", label: "Country names" },
      { id: "capitals", label: "Capitals" },
    ],
  },
  {
    title: "Places",
    layers: [
      { id: "cities", label: "Major cities" },
      { id: "landmarks", label: "Landmarks" },
    ],
  },
  {
    title: "Physical geography",
    layers: [
      { id: "mountains", label: "Mountains" },
      { id: "rivers", label: "Rivers" },
      { id: "lakes", label: "Lakes" },
      { id: "islands", label: "Islands" },
      { id: "regions", label: "Regions" },
      { id: "waters", label: "Oceans and seas" },
    ],
  },
];

const swatch = (id: LayerId) => (id === "borders" || id === "labels" ? "#e7eef7" : LAYER_COLORS[id]);

interface LayersPanelProps {
  open: boolean;
  layers: LayerState;
  status: LayerStatus;
  returnFocusRef: RefObject<HTMLElement | null>;
  onToggle: (id: LayerId) => void;
  onRetry: () => void;
  onContinent: (name: string) => void;
  onClose: () => void;
}

export function LayersPanel({ open, layers, status, returnFocusRef, onToggle, onRetry, onContinent, onClose }: LayersPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panelRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      // Only pull focus back if it would otherwise be lost.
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
  const failed = Object.values(status).includes("error");

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Map layers"
      tabIndex={-1}
      className="glass absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 max-h-[min(60dvh,calc(100dvh-10.5rem))] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-3 outline-none sm:inset-x-auto sm:bottom-auto sm:right-[4.75rem] sm:top-[5.5rem] sm:max-h-[calc(100dvh-12rem)] sm:w-[22rem]"
    >
      <div className="flex items-center justify-between pl-1">
        <h2 className="font-display text-lg font-bold tracking-tight text-mist">Map layers</h2>
        <IconButton label="Close map layers" hideTooltip onClick={onClose} className="size-10">
          <X className="size-5" />
        </IconButton>
      </div>

      {GROUPS.map((group) => (
        <fieldset key={group.title} className="mt-2 min-w-0">
          <legend className="px-1 pb-1.5 text-xs font-medium text-fog">{group.title}</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {group.layers.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={layers[id]}
                onClick={() => onToggle(id)}
                className={cn(
                  "flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70",
                  layers[id] ? "border-teal/45 bg-teal/15 text-mist" : "border-white/10 bg-white/[0.03] text-fog hover:text-mist",
                )}
              >
                {status[id] === "loading" ? (
                  <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin text-teal-soft" />
                ) : (
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-full border border-black/40" style={{ background: swatch(id), opacity: layers[id] ? 1 : 0.45 }} />
                )}
                <span className="min-w-0 break-words leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      {failed && (
        <div role="alert" className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-gold/25 bg-gold/[0.07] p-2.5 text-sm text-mist">
          <span>Some map data didn&rsquo;t load.</span>
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-gold-soft hover:underline">
            <RefreshCw aria-hidden="true" className="size-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="mt-3">
        <h3 className="px-1 text-xs font-medium text-fog">Explore continents</h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {Object.keys(CONTINENT_VIEWS).map((name) => (
            <button key={name} type="button" onClick={() => onContinent(name)} className={CHIP_CLASS}>
              {name}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-3 px-1 text-[11px] leading-snug text-fog/90">
        Zoom in to reveal smaller places. Geography from Natural Earth (public domain); country facts from mledoze/countries (ODbL).
      </p>
    </div>
  );
}
