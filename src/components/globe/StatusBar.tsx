"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { useGlobeSnapshot } from "@/hooks/useGlobeSnapshot";
import type { GlobeController } from "@/lib/cesium/controller";
import { cn } from "@/lib/cn";
import { formatAltitude, formatHeading, formatLatitude, formatLongitude } from "@/lib/format";
import { formatCopyCoords, zoomLevelName } from "@/lib/places/format";

interface StatusBarProps {
  controller: GlobeController | null;
  /** Receives CesiumJS' required data-attribution credits. */
  creditRef: RefObject<HTMLDivElement | null>;
}

function Readout({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11px] leading-none text-fog">{label}</dt>
      <dd className="mt-1 truncate text-sm font-medium tabular-nums text-mist">{value}</dd>
    </div>
  );
}

/** Copies the coordinates under the screen centre. */
function CopyCoordinates({ latitude, longitude }: { latitude: number | null; longitude: number | null }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <IconButton
      label={copied ? "Coordinates copied" : "Copy view coordinates"}
      tooltipSide="top"
      disabled={latitude === null || longitude === null}
      className="size-9"
      onClick={async () => {
        if (latitude === null || longitude === null) return;
        try {
          await navigator.clipboard.writeText(formatCopyCoords(latitude, longitude));
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1800);
        } catch {
          /* clipboard blocked: nothing to do */
        }
      }}
    >
      {copied ? <Check className="size-4 text-teal-soft" /> : <Copy className="size-4" />}
    </IconButton>
  );
}

export function StatusBar({ controller, creditRef }: StatusBarProps) {
  const snapshot = useGlobeSnapshot(controller);
  const ready = Boolean(controller);

  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
      <div className="glass pointer-events-auto mx-auto flex max-w-[1600px] items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-4 py-2.5">
        <dl className="flex min-w-0 items-center gap-x-4 sm:gap-x-8" aria-label="Camera position">
          <Readout label="Altitude" value={ready ? formatAltitude(snapshot.altitude) : "–"} className="shrink-0" />
          <Readout
            label="Position"
            value={ready ? `${formatLatitude(snapshot.latitude)}, ${formatLongitude(snapshot.longitude)}` : "–"}
            className="sm:hidden"
          />
          <Readout
            label="Latitude"
            value={ready ? formatLatitude(snapshot.latitude) : "–"}
            className="hidden min-w-[5.5rem] sm:block"
          />
          <Readout
            label="Longitude"
            value={ready ? formatLongitude(snapshot.longitude) : "–"}
            className="hidden min-w-[5.5rem] sm:block"
          />
          <Readout label="Heading" value={ready ? formatHeading(snapshot.heading) : "–"} className="hidden md:block" />
          {snapshot.elevation !== null && (
            <Readout label="Elevation" value={`${snapshot.elevation.toLocaleString("en-US")} m`} className="hidden sm:block" />
          )}
          <Readout label="Zoom level" value={ready ? zoomLevelName(snapshot.altitude) : "–"} className="hidden lg:block" />
        </dl>

        <div className="flex min-w-0 shrink items-center justify-end gap-3 text-right">
          <span className="hidden sm:inline-flex">
            <CopyCoordinates latitude={snapshot.latitude} longitude={snapshot.longitude} />
          </span>
          <div className="hidden min-w-0 sm:block">
            <p className="text-[11px] leading-none text-fog">Imagery</p>
            <p className={cn("mt-1 truncate text-sm font-medium", snapshot.imageryFellBack ? "text-gold-soft" : "text-mist")}>
              {ready ? snapshot.imageryLabel : "–"}
            </p>
          </div>
          <div ref={creditRef} className="credit-slot min-w-0 shrink-0 sm:max-w-[16rem]" />
        </div>
      </div>
    </footer>
  );
}
