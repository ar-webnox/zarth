"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { LogoMark } from "@/components/brand/LogoMark";
import { cn } from "@/lib/cn";
import { siteConfig } from "@/lib/config";
import type { LoadStatus } from "@/lib/cesium/types";

interface LoadingScreenProps {
  status: LoadStatus;
  error: string | null;
}

const RING_RADIUS = 58;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Full-screen intro shown instantly from the server render; fades out once the globe has real imagery. */
export function LoadingScreen({ status, error }: LoadingScreenProps) {
  const [exited, setExited] = useState(false);
  const done = status.phase === "ready" && !error;

  if (done && exited) return null;

  const progress = Math.min(Math.max(status.progress, 0.02), 1);

  return (
    <div
      className={cn(
        "absolute inset-0 z-50 flex flex-col items-center justify-center px-6 text-center",
        "bg-[radial-gradient(ellipse_at_50%_38%,#0d2139_0%,#06101d_48%,#03070d_100%)] transition-opacity duration-700 ease-out",
        done && "pointer-events-none opacity-0",
      )}
      onTransitionEnd={(event) => {
        if (done && event.target === event.currentTarget) setExited(true);
      }}
    >
      <div className="relative grid size-36 place-items-center">
        <svg viewBox="0 0 140 140" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
          <circle cx="70" cy="70" r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
          {!error && (
            <circle
              cx="70"
              cy="70"
              r={RING_RADIUS}
              fill="none"
              stroke="#d6b25e"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
              style={{ transition: "stroke-dashoffset 500ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
            />
          )}
        </svg>
        <LogoMark size={88} />
      </div>

      <Logo variant="wordmark" height={30} className="mt-9" />
      <p className="mt-3 text-sm text-fog">{siteConfig.tagline}</p>

      {error ? (
        <div role="alert" className="mt-8 flex max-w-sm flex-col items-center gap-4">
          <p className="flex items-start gap-2 text-sm leading-relaxed text-mist">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-gold" />
            <span>{error}</span>
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-teal/40 bg-teal/10 px-5 text-sm font-medium text-teal-soft transition hover:bg-teal/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            Reload
          </button>
        </div>
      ) : (
        <p
          role="progressbar"
          aria-label="Loading the globe"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={status.message}
          className="mt-8 text-sm text-fog"
        >
          {status.message}
        </p>
      )}
    </div>
  );
}
