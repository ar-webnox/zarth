"use client";

import { House, Layers, Map as MapIcon, Maximize, Minimize, Minus, Plus, Rotate3d, SlidersHorizontal } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useGlobeSnapshot } from "@/hooks/useGlobeSnapshot";
import type { GlobeController } from "@/lib/cesium/controller";

interface GlobeControlsProps {
  controller: GlobeController | null;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
  settingsOpen: boolean;
  settingsButtonRef: React.RefObject<HTMLButtonElement | null>;
  onToggleSettings: () => void;
  layersOpen: boolean;
  layersButtonRef: React.RefObject<HTMLButtonElement | null>;
  onToggleLayers: () => void;
  viewOpen: boolean;
  viewButtonRef: React.RefObject<HTMLButtonElement | null>;
  onToggleView: () => void;
}

function Divider() {
  return <span aria-hidden="true" className="mx-2 my-1 h-px bg-white/10" />;
}

/** The compass needle rotates against the camera heading; click to point north again. */
function Compass({ controller }: { controller: GlobeController | null }) {
  const { heading } = useGlobeSnapshot(controller);
  const offNorth = heading > 0.5 && heading < 359.5;

  return (
    <IconButton label="Reset to north" disabled={!controller} onClick={() => controller?.resetNorth()}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity={offNorth ? 0.5 : 0.25} strokeWidth="1.5" />
        <g style={{ transform: `rotate(${-heading}deg)`, transformOrigin: "12px 12px" }}>
          <path d="M12 3.6 15.4 12H8.6Z" fill="#d6b25e" />
          <path d="M12 20.4 8.6 12h6.8Z" fill="currentColor" fillOpacity="0.5" />
        </g>
      </svg>
    </IconButton>
  );
}

/** Tilts the view for a 3D look at the terrain; only useful once the camera is reasonably close. */
function TiltButton({ controller }: { controller: GlobeController | null }) {
  const { altitude, pitch } = useGlobeSnapshot(controller);
  const tilted = pitch > -77;
  const available = tilted || altitude < 4_000_000;
  return (
    <IconButton
      label={tilted ? "Top-down view" : available ? "Tilt view" : "Tilt view (zoom in first)"}
      pressed={tilted}
      disabled={!controller || !available}
      onClick={() => controller?.toggleTilt()}
    >
      <Rotate3d className="size-5" />
    </IconButton>
  );
}

export function GlobeControls({
  controller,
  fullscreen,
  settingsOpen,
  settingsButtonRef,
  onToggleSettings,
  layersOpen,
  layersButtonRef,
  onToggleLayers,
  viewOpen,
  viewButtonRef,
  onToggleView,
}: GlobeControlsProps) {
  const disabled = !controller;

  return (
    <div
      role="toolbar"
      aria-label="Globe controls"
      aria-orientation="vertical"
      className="globe-toolbar glass absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col rounded-2xl p-1 sm:right-5"
    >
      <Compass controller={controller} />
      <Divider />
      <IconButton label="Zoom in" disabled={disabled} onClick={() => controller?.zoomIn()}>
        <Plus className="size-5" />
      </IconButton>
      <IconButton label="Zoom out" disabled={disabled} onClick={() => controller?.zoomOut()}>
        <Minus className="size-5" />
      </IconButton>
      <IconButton label="Reset view" disabled={disabled} onClick={() => controller?.flyHome()}>
        <House className="size-5" />
      </IconButton>
      <TiltButton controller={controller} />
      <IconButton
        ref={viewButtonRef}
        label="Earth view"
        pressed={viewOpen}
        aria-expanded={viewOpen}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={onToggleView}
      >
        <MapIcon className="size-5" />
      </IconButton>
      <IconButton
        ref={layersButtonRef}
        label="Map layers"
        pressed={layersOpen}
        aria-expanded={layersOpen}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={onToggleLayers}
      >
        <Layers className="size-5" />
      </IconButton>
      <Divider />
      {fullscreen.supported && (
        <IconButton
          label={fullscreen.active ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={fullscreen.toggle}
        >
          {fullscreen.active ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
        </IconButton>
      )}
      <IconButton
        ref={settingsButtonRef}
        label="Globe settings"
        pressed={settingsOpen}
        aria-expanded={settingsOpen}
        aria-haspopup="dialog"
        onClick={onToggleSettings}
      >
        <SlidersHorizontal className="size-5" />
      </IconButton>
    </div>
  );
}
