"use client";

import { ArrowLeft, Check, Copy, ExternalLink, LoaderCircle, Navigation, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WikiSummary } from "@/components/geo/WikiSummary";
import { PlaceIcon } from "@/components/search/PlaceIcon";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/cn";
import { PROVIDER_ATTRIBUTION, type Place } from "@/lib/geocoding/types";
import {
  KIND_LABEL,
  extentSizeKm,
  formatCopyCoords,
  formatDecimalCoords,
  formatDmsCoords,
  formatKm,
  formatPopulation,
  openStreetMapUrl,
} from "@/lib/places/format";

export interface LocationSelection {
  place: Place;
  /** True while a dropped pin is being identified. */
  loading?: boolean;
  /** Set when identifying a dropped pin failed. */
  error?: string;
  /** More specific type than the place kind, e.g. "Mountain range". */
  typeLabel?: string;
  description?: string;
  /** Countries the feature lies in; each opens its country card. */
  countryLinks?: { id: string; name: string; flag?: string }[];
  /** Wikipedia page to summarise, when the feature has a well-defined name. */
  wiki?: { title: string; alt?: string };
  dataNote?: string;
}

interface LocationPanelProps {
  selection: LocationSelection;
  /** Hide on phones while another bottom sheet (settings) is open. */
  hiddenOnMobile: boolean;
  onFlyHere: (place: Place) => void;
  onOpenCountry: (id: string) => void;
  onBack?: () => void;
  onClose: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      el.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] leading-none text-fog">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-mist">{value}</dd>
    </div>
  );
}

/** Details for the selected place or dropped pin: hierarchy, coordinates, facts and actions. */
export function LocationPanel({ selection, hiddenOnMobile, onFlyHere, onOpenCountry, onBack, onClose }: LocationPanelProps) {
  const { place, loading, error, typeLabel, description, countryLinks, wiki, dataNote } = selection;
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => setCopied(false), [place.id]);

  const copy = async () => {
    if (await copyText(formatCopyCoords(place.latitude, place.longitude))) {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  const size = extentSizeKm(place.extent);
  const facts: Array<[string, string]> = [];
  if (place.region && place.kind !== "region") facts.push(["Region", place.region]);
  if (place.country && place.kind !== "country") facts.push(["Country", place.countryCode ? `${place.country} (${place.countryCode})` : place.country]);
  if (place.kind === "country" && place.countryCode) facts.push(["Country code", place.countryCode]);
  if (place.elevation !== undefined) facts.push(["Elevation", `${formatPopulation(Math.round(place.elevation))} m`]);
  if (place.population) facts.push(["Population", formatPopulation(place.population)]);
  if (place.timezone) facts.push(["Time zone", place.timezone]);
  // A river's or street's bounding box is not a meaningful size.
  if (size && place.kind !== "address" && place.kind !== "river") facts.push(["Extent", `${formatKm(size.width)} × ${formatKm(size.height)}`]);

  const attribution =
    place.source === "photon" || place.source === "nominatim" || place.source === "open-meteo" ? PROVIDER_ATTRIBUTION[place.source] : null;

  return (
    <section
      aria-label="Location details"
      className={cn(
        "glass absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 max-h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-3",
        "sm:inset-x-auto sm:bottom-auto sm:left-5 sm:top-[5.5rem] sm:max-h-[calc(100dvh-12rem)] sm:w-[22rem]",
        hiddenOnMobile && "max-sm:hidden",
      )}
    >
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-fog transition hover:bg-white/[0.06] hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to country
        </button>
      )}

      <div className="flex items-start gap-3">
        <PlaceIcon kind={place.kind} className="mt-0.5 size-11 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-fog">{typeLabel ?? KIND_LABEL[place.kind]}</p>
          <h2 className="break-words text-lg font-semibold leading-snug tracking-tight text-mist">{place.name || "Selected location"}</h2>
          {place.subtitle && <p className="mt-0.5 break-words text-sm text-fog">{place.subtitle}</p>}
        </div>
        <IconButton label="Close location details" hideTooltip onClick={onClose} className="-mr-1 -mt-1 size-10">
          <X className="size-5" />
        </IconButton>
      </div>

      {loading && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-fog">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-teal-soft" />
          Identifying this location…
        </p>
      )}
      {!loading && error && (
        <p role="alert" className="mt-3 break-words rounded-xl border border-gold/25 bg-gold/[0.07] p-3 text-sm text-mist">
          {error}
        </p>
      )}
      {!loading && !error && place.kind === "pin" && !place.subtitle && place.name === "Dropped pin" && (
        <p className="mt-3 text-sm text-fog">No address data here. This is probably open ocean or a remote area.</p>
      )}

      {description && <p className="mt-3 px-1 text-sm leading-relaxed text-mist/90">{description}</p>}

      {countryLinks && countryLinks.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 px-1" aria-label="Countries">
          {countryLinks.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onOpenCountry(c.id)}
              className="rounded-full border border-teal/30 bg-teal/10 px-3 py-1.5 text-sm text-teal-soft transition hover:bg-teal/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
            >
              {c.flag} {c.name}
            </button>
          ))}
        </div>
      )}

      {wiki && <WikiSummary key={`${wiki.title}|${wiki.alt ?? ""}`} title={wiki.title} alt={wiki.alt} />}

      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] leading-none text-fog">Coordinates</p>
            <p className="mt-1.5 break-words text-sm font-medium tabular-nums text-mist">{formatDecimalCoords(place.latitude, place.longitude)}</p>
            <p className="mt-1 break-words text-xs tabular-nums text-fog">{formatDmsCoords(place.latitude, place.longitude)}</p>
          </div>
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Coordinates copied" : "Copy coordinates"}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-xs text-mist transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
          >
            {copied ? <Check aria-hidden="true" className="size-3.5 text-teal-soft" /> : <Copy aria-hidden="true" className="size-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 px-1">
          {facts.map(([label, value]) => (
            <Fact key={label} label={label} value={value} />
          ))}
        </dl>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onFlyHere(place)}
          className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-teal/40 bg-teal/10 px-4 text-sm font-medium text-teal-soft transition hover:bg-teal/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          <Navigation aria-hidden="true" className="size-4" />
          {place.kind === "pin" ? "Zoom in here" : "Fly here"}
        </button>
        <a
          href={openStreetMapUrl(place)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/12 px-4 text-sm text-mist transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          <ExternalLink aria-hidden="true" className="size-4" />
          OpenStreetMap
        </a>
      </div>

      {dataNote && !attribution && <p className="mt-3 px-1 text-[11px] leading-snug text-fog/90">Data: {dataNote}</p>}

      {attribution && (
        <p className="mt-3 px-1 text-[11px] leading-snug text-fog/90">
          Data:{" "}
          <a href={attribution.href} target="_blank" rel="noopener noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-mist">
            {attribution.label}
          </a>
        </p>
      )}
    </section>
  );
}
