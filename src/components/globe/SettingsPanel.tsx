"use client";

import { Download, RotateCcw, X } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { siteConfig } from "@/lib/config";
import { useEffect, useRef, type RefObject } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { DEFAULT_SETTINGS, type GlobeSettings } from "@/lib/cesium/types";

interface SettingsPanelProps {
  open: boolean;
  settings: GlobeSettings;
  canInstall: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
  onChange: (patch: Partial<GlobeSettings>) => void;
  onReset: () => void;
  onInstall: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS = [
  { value: "balanced", label: "Balanced" },
  { value: "high", label: "High" },
] as const;

export function SettingsPanel({
  open,
  settings,
  canInstall,
  returnFocusRef,
  onChange,
  onReset,
  onInstall,
  onClose,
}: SettingsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  // Move focus into the panel when it opens and back to its trigger when it closes.
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panelRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      returnFocusRef.current?.focus({ preventScroll: true });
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

  const isDefault = (Object.keys(DEFAULT_SETTINGS) as Array<keyof GlobeSettings>).every(
    (key) => settings[key] === DEFAULT_SETTINGS[key],
  );

  return (
    <>
      <button
        type="button"
        aria-label="Close settings"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 z-[35] cursor-default"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Globe settings"
        tabIndex={-1}
        className="glass absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 max-h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-2 outline-none sm:inset-x-auto sm:bottom-auto sm:right-[4.75rem] sm:top-[5.5rem] sm:max-h-[calc(100dvh-7.5rem)] sm:w-[22rem]"
      >
        <div className="flex items-center justify-between pl-3 pr-1 pt-1">
          <h2 className="font-display text-lg font-bold tracking-tight text-mist">Globe settings</h2>
          <IconButton label="Close settings" hideTooltip onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </div>

        <div className="mt-1 grid gap-0.5">
          <Switch
            label="Atmosphere"
            description="Glowing horizon and haze around the planet."
            checked={settings.atmosphere}
            onChange={(atmosphere) => onChange({ atmosphere })}
          />
          <Switch
            label="Day and night"
            description="Light the globe from the sun's current position."
            checked={settings.lighting}
            onChange={(lighting) => onChange({ lighting })}
          />
          <Switch
            label="Auto-rotate"
            description="Slowly turn the globe while you're not touching it."
            checked={settings.autoRotate}
            onChange={(autoRotate) => onChange({ autoRotate })}
          />
        </div>

        <div className="px-3 pb-2 pt-3">
          <p className="text-sm font-medium text-mist">Render quality</p>
          <p className="mb-2 mt-0.5 text-xs leading-snug text-fog">
            High sharpens imagery and edges and uses more battery.
          </p>
          <Segmented
            label="Render quality"
            value={settings.quality}
            options={QUALITY_OPTIONS}
            onChange={(quality) => onChange({ quality })}
          />
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-1 pt-2">
          <button
            type="button"
            onClick={onReset}
            disabled={isDefault}
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-fog transition hover:bg-white/[0.06] hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70 disabled:pointer-events-none disabled:opacity-40"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            Restore defaults
          </button>
          {canInstall && (
            <button
              type="button"
              onClick={onInstall}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3.5 text-sm font-medium text-gold-soft transition hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              <Download aria-hidden="true" className="size-4" />
              Install {siteConfig.name}
            </button>
          )}
        </div>

        <div className="mt-2 flex items-center gap-3 border-t border-white/10 px-3 pb-2 pt-3">
          <LogoMark size={28} />
          <p className="text-xs leading-snug text-fog">
            <span className="font-medium text-mist">{siteConfig.name}</span> {siteConfig.tagline}. Imagery and engine credits are in the status bar.
          </p>
        </div>
      </div>
    </>
  );
}
