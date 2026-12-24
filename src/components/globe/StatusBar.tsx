"use client";

import type { RefObject } from "react";
import { useGlobeSnapshot } from "@/hooks/useGlobeSnapshot";
import type { GlobeController } from "@/lib/cesium/controller";
import { cn } from "@/lib/cn";
import { formatAltitude, formatHeading, formatLatitude, formatLongitude } from "@/lib/format";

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
        </dl>

        <div className="flex min-w-0 shrink items-center justify-end gap-3 text-right">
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
