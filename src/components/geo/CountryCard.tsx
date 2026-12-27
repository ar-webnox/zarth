"use client";

import { LoaderCircle, Navigation, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PlaceIcon } from "@/components/search/PlaceIcon";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/cn";
import { loadLayer } from "@/lib/geo/data";
import type { Countries, GeoItem, ItemLayer } from "@/lib/geo/types";
import { formatPopulation } from "@/lib/places/format";
import { CHIP_CLASS, INFO_PANEL_CLASS } from "./panel";
import { WikiSummary } from "./WikiSummary";

interface CountryCardProps {
  countries: Countries;
  id: string;
  hiddenOnMobile: boolean;
  onClose: () => void;
  onFly: (id: string) => void;
  onSelectItem: (item: GeoItem, returnTo: string) => void;
  onSelectCountry: (id: string) => void;
  onSelectContinent: (name: string) => void;
  /** Markers to show on the globe for the open tab. */
  onFocusItems: (items: GeoItem[]) => void;
}

type Tab = "overview" | "cities" | "nature" | "landmarks";

const TABS: { id: Tab; label: string; layers: ItemLayer[] }[] = [
  { id: "overview", label: "Overview", layers: ["capitals"] },
  { id: "cities", label: "Cities", layers: ["cities"] },
  { id: "nature", label: "Nature", layers: ["mountains", "rivers", "lakes", "islands", "regions"] },
  { id: "landmarks", label: "Landmarks", layers: ["landmarks"] },
];

const GROUP_TITLES: Partial<Record<ItemLayer, string>> = {
  cities: "Major cities",
  mountains: "Mountains and ranges",
  rivers: "Rivers",
  lakes: "Lakes",
  islands: "Islands",
  regions: "Geographical regions",
  landmarks: "Landmarks",
};

const LIMIT = 14;

const UNAVAILABLE = "Not available";

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.035] p-3">
      <dt className="text-[11px] leading-none text-fog">{label}</dt>
      <dd className={cn("mt-1.5 break-words font-semibold leading-tight", value === UNAVAILABLE ? "text-sm text-fog" : "text-base text-mist")}>{value}</dd>
      {note && <p className="mt-1 text-[11px] leading-snug text-fog">{note}</p>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="shrink-0 text-sm text-fog">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm text-mist">{value}</dd>
    </div>
  );
}

/** Loads the layers a tab needs and keeps only what belongs to this country. */
function useCountryItems(id: string, layers: ItemLayer[]) {
  const [state, setState] = useState<{ key: string; groups: [ItemLayer, GeoItem[]][]; failed: boolean } | null>(null);
  const key = `${id}|${layers.join(",")}`;

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled(layers.map((layer) => loadLayer(layer))).then((results) => {
      if (cancelled) return;
      const groups = results.map((r, i): [ItemLayer, GeoItem[]] => {
        const items = r.status === "fulfilled" ? r.value.filter((item) => item.countries.includes(id)) : [];
        items.sort((a, b) => (b.population ?? 0) - (a.population ?? 0) || a.rank - b.rank || (b.elevation ?? 0) - (a.elevation ?? 0));
        return [layers[i], items];
      });
      setState({ key, groups, failed: results.some((r) => r.status === "rejected") });
    });
    return () => {
      cancelled = true;
    };
    // `key` captures id + layers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state?.key === key ? state : null;
}

export function CountryCard({
  countries,
  id,
  hiddenOnMobile,
  onClose,
  onFly,
  onSelectItem,
  onSelectCountry,
  onSelectContinent,
  onFocusItems,
}: CountryCardProps) {
  const info = countries.info[id];
  const shape = countries.byId.get(id);
  const [tab, setTab] = useState<Tab>("overview");
  const [expanded, setExpanded] = useState<Partial<Record<ItemLayer, boolean>>>({});
  const layers = useMemo(() => TABS.find((t) => t.id === tab)!.layers, [tab]);
  const data = useCountryItems(id, layers);

  useEffect(() => {
    setTab("overview");
    setExpanded({});
  }, [id]);

  useEffect(() => {
    if (data) onFocusItems(data.groups.flatMap(([, items]) => items.slice(0, LIMIT)));
  }, [data, onFocusItems]);

  if (!info || !shape) return null;

  const capital = data?.groups.find(([layer]) => layer === "capitals")?.[1][0];
  const capitalNames = info.capitals?.join(", ") ?? capital?.name;
  const density = info.population && info.area ? info.population / info.area : undefined;
  const neighbours = (info.borders ?? []).filter((n) => countries.info[n]);
  const status = info.type === "Dependency" ? "Dependency or territory" : info.unMember ? "UN member state" : info.type === "Disputed" ? "Disputed status" : undefined;

  return (
    <section aria-label={`${info.name} details`} className={cn(INFO_PANEL_CLASS, hiddenOnMobile && "max-sm:hidden")}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-2xl">
          {info.flag ?? "🌍"}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-display text-xl font-bold leading-tight tracking-tight text-mist">{info.name}</h2>
          {info.official && info.official !== info.name && <p className="mt-0.5 break-words text-xs text-fog">{info.official}</p>}
        </div>
        <IconButton label="Close country details" hideTooltip onClick={onClose} className="-mr-1 -mt-1 size-10">
          <X className="size-5" />
        </IconButton>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => onSelectContinent(info.continent)} className={CHIP_CLASS}>
          {info.continent}
        </button>
        {info.subregion && info.subregion !== info.continent && <span className="px-2 text-sm text-fog">{info.subregion}</span>}
        <button
          type="button"
          onClick={() => onFly(id)}
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-xl border border-teal/40 bg-teal/10 px-3 text-sm font-medium text-teal-soft transition hover:bg-teal/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          <Navigation aria-hidden="true" className="size-4" />
          Fly here
        </button>
      </div>

      <div role="tablist" aria-label="Country sections" className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-black/25 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "min-w-0 truncate rounded-lg px-1 py-2 text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70",
              tab === t.id ? "bg-white/10 font-medium text-mist" : "text-fog hover:text-mist",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === "overview" && (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <Stat
                label="Population"
                value={info.population ? formatPopulation(info.population) : UNAVAILABLE}
                note={info.population && info.populationYear ? `Estimate, ${info.populationYear}` : undefined}
              />
              <Stat
                label="Area"
                value={info.area ? `${formatPopulation(info.area)} km²` : UNAVAILABLE}
                note={density ? `${density < 10 ? density.toFixed(1) : formatPopulation(Math.round(density))} people per km²` : undefined}
              />
            </dl>
            <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.035] p-3">
              <p className="text-[11px] leading-none text-fog">{(info.capitals?.length ?? 0) > 1 ? "Capitals" : "Capital"}</p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <p className={cn("min-w-0 break-words text-base font-semibold", capitalNames ? "text-mist" : "text-sm text-fog")}>{capitalNames ?? UNAVAILABLE}</p>
                {capital && (
                  <button type="button" onClick={() => onSelectItem(capital, id)} className={cn(CHIP_CLASS, "shrink-0")}>
                    Visit
                  </button>
                )}
              </div>
            </div>

            <WikiSummary key={id} title={info.name} alt={info.official} />

            <dl className="mt-3 divide-y divide-white/[0.07] px-1">
              {info.languages && <Row label="Languages" value={info.languages.join(", ")} />}
              {info.currencies && <Row label="Currency" value={info.currencies.map((c) => `${c.name} (${c.code})`).join(", ")} />}
              {info.calling && <Row label="Calling code" value={info.calling} />}
              {info.tld && <Row label="Internet domain" value={info.tld} />}
              {info.demonym && <Row label="People" value={info.demonym} />}
              {info.landlocked !== undefined && <Row label="Coastline" value={info.landlocked ? "Landlocked" : "Has a coastline"} />}
              {status && <Row label="Status" value={status} />}
            </dl>

            {neighbours.length > 0 && (
              <div className="mt-3">
                <h3 className="px-1 text-xs font-medium text-fog">Neighbouring countries</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {neighbours.map((n) => (
                    <button key={n} type="button" onClick={() => onSelectCountry(n)} className={CHIP_CLASS}>
                      {countries.info[n].flag} {countries.info[n].name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab !== "overview" && !data && (
          <p role="status" className="flex items-center gap-2 px-1 py-5 text-sm text-fog">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-teal-soft" /> Loading…
          </p>
        )}

        {tab !== "overview" && data && (
          <>
            {data.failed && <p role="alert" className="mt-3 px-1 text-sm text-gold-soft">Some data couldn&rsquo;t be loaded. Close the card and try again.</p>}
            {data.groups.every(([, items]) => !items.length) && !data.failed && (
              <p className="px-1 py-5 text-sm text-fog">No entries for {info.name} in the bundled data.</p>
            )}
            {data.groups.map(([layer, items]) =>
              items.length ? (
                <div key={layer} className="mt-3">
                  <h3 className="px-1 text-xs font-medium text-fog">{GROUP_TITLES[layer]}</h3>
                  <ul className="mt-1 grid gap-0.5">
                    {items.slice(0, expanded[layer] ? undefined : LIMIT).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelectItem(item, id)}
                          className="flex w-full min-w-0 items-center gap-3 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
                        >
                          <PlaceIcon kind={item.kind} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-mist">{item.name}</span>
                            <span className="block truncate text-xs text-fog">
                              {item.population ? `${formatPopulation(item.population)} people` : item.elevation ? `${formatPopulation(item.elevation)} m` : item.type}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {items.length > LIMIT && !expanded[layer] && (
                    <button type="button" onClick={() => setExpanded((e) => ({ ...e, [layer]: true }))} className="mt-1 px-2 py-1 text-sm text-teal-soft hover:underline">
                      Show all {items.length}
                    </button>
                  )}
                </div>
              ) : null,
            )}
          </>
        )}
      </div>

      <p className="mt-4 px-1 text-[11px] leading-snug text-fog/90">
        Data: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Natural Earth</a> (boundaries, population, places) and{" "}
        <a href="https://github.com/mledoze/countries" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">mledoze/countries</a> (ODbL). Boundaries are approximate and imply no political position.
      </p>
    </section>
  );
}
