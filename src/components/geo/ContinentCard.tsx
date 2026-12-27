"use client";

import { Earth, X } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/cn";
import type { Countries } from "@/lib/geo/types";
import { formatPopulation } from "@/lib/places/format";
import { CHIP_CLASS, INFO_PANEL_CLASS } from "./panel";
import { WikiSummary } from "./WikiSummary";

interface ContinentCardProps {
  name: string;
  countries: Countries | null;
  hiddenOnMobile: boolean;
  onSelectCountry: (id: string) => void;
  onClose: () => void;
}

export function ContinentCard({ name, countries, hiddenOnMobile, onSelectCountry, onClose }: ContinentCardProps) {
  const members = countries
    ? Object.entries(countries.info)
        .filter(([id, info]) => info.continent === name && countries.byId.has(id))
        .sort(([, a], [, b]) => (b.population ?? 0) - (a.population ?? 0))
    : [];
  const population = members.reduce((sum, [, c]) => sum + (c.population ?? 0), 0);
  const area = members.reduce((sum, [, c]) => sum + (c.area ?? 0), 0);

  return (
    <section aria-label={`${name} details`} className={cn(INFO_PANEL_CLASS, hiddenOnMobile && "max-sm:hidden")}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-teal-soft">
          <Earth className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-fog">Continent</p>
          <h2 className="font-display text-xl font-bold tracking-tight text-mist">{name}</h2>
        </div>
        <IconButton label="Close continent details" hideTooltip onClick={onClose} className="size-10">
          <X className="size-5" />
        </IconButton>
      </div>

      <WikiSummary key={name} title={name} />

      {countries ? (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {[
              ["Countries and territories", String(members.length)],
              ["Population", population ? formatPopulation(population) : "Not available"],
              ["Land area", area ? `${formatPopulation(area)} km²` : "Not available"],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-xl border border-white/10 bg-white/[0.035] p-2.5">
                <dt className="text-[11px] leading-tight text-fog">{label}</dt>
                <dd className="mt-1 break-words text-sm font-semibold text-mist">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {members.map(([id, info]) => (
              <button key={id} type="button" onClick={() => onSelectCountry(id)} className={CHIP_CLASS}>
                {info.flag} {info.name}
              </button>
            ))}
          </div>
          <p className="mt-3 px-1 text-[11px] text-fog/90">Totals add up the listed entries from Natural Earth and mledoze/countries.</p>
        </>
      ) : (
        <p className="mt-3 px-1 text-sm text-fog">Country data is not available yet.</p>
      )}
    </section>
  );
}
