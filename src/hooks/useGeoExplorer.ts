"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { LocationSelection } from "@/components/globe/LocationPanel";
import type { GlobeController, GlobeHover, GlobePick } from "@/lib/cesium/controller";
import { reversePlace } from "@/lib/geocoding/client";
import type { Place } from "@/lib/geocoding/types";
import { loadCountries, loadLayer, loadWaters, type WaterItem } from "@/lib/geo/data";
import { countryAt, waterAt } from "@/lib/geo/spatial";
import type { Countries, GeoItem, ItemLayer, LayerId } from "@/lib/geo/types";
import { searchHistory } from "@/lib/places/history";
import { reverseZoomForAltitude } from "@/lib/places/format";

/** Below this altitude a click means "what is exactly here?"; above it, "which country is this?". */
const PIN_ALTITUDE = 300_000;
const STORAGE_KEY = "zarth:layers:v1";

export type LayerState = Record<LayerId, boolean>;
export type LayerStatus = Partial<Record<LayerId, "loading" | "error">>;

export const DEFAULT_LAYERS: LayerState = {
  borders: true, labels: true, capitals: false, cities: false, landmarks: false,
  mountains: false, rivers: false, lakes: false, islands: false, regions: false, waters: false,
};
const ITEM_LAYERS: ItemLayer[] = ["capitals", "cities", "landmarks", "mountains", "rivers", "lakes", "islands", "regions", "waters"];

export const CONTINENT_VIEWS: Record<string, [lat: number, lon: number, altitude: number]> = {
  Africa: [2, 18, 11_000_000],
  Asia: [35, 90, 13_000_000],
  Europe: [52, 15, 6_000_000],
  "North America": [46, -100, 11_000_000],
  "South America": [-18, -60, 10_000_000],
  Oceania: [-20, 145, 10_000_000],
  Antarctica: [-85, 0, 9_000_000],
};

export type ExplorerSelection =
  | ({ type: "place"; returnTo?: string } & LocationSelection)
  | { type: "country"; id: string }
  | { type: "continent"; name: string };

export function useGeoExplorer(controller: GlobeController | null, tooltipRef: RefObject<HTMLDivElement | null>) {
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<LayerStatus>({});
  const [countries, setCountries] = useState<Countries | null>(null);
  const [selection, setSelection] = useState<ExplorerSelection | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const layersRef = useRef(layers);
  layersRef.current = layers;
  const countriesRef = useRef(countries);
  countriesRef.current = countries;
  const watersRef = useRef<WaterItem[] | null>(null);
  const reverseAbort = useRef<AbortController | null>(null);
  const hoverId = useRef<string | null>(null);
  const selectedCountry = useRef<string | null>(null);
  selectedCountry.current = selection?.type === "country" ? selection.id : null;

  /* ───────────── layer preferences ───────────── */

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<LayerState> | null;
      if (stored) {
        setLayers((current) => {
          const next = { ...current };
          for (const key of Object.keys(next) as LayerId[]) if (typeof stored[key] === "boolean") next[key] = stored[key] as boolean;
          return next;
        });
      }
    } catch {
      /* storage unavailable: defaults */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layers));
    } catch {
      /* not persisted */
    }
  }, [layers, hydrated]);

  const toggleLayer = useCallback((id: LayerId) => {
    setLayers((current) => ({ ...current, [id]: !current[id] }));
  }, []);
  const retryLayers = useCallback(() => setRetryTick((n) => n + 1), []);

  const mark = useCallback((id: LayerId, value: "loading" | "error" | undefined) => {
    setStatus((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);

  /* ───────────── load data and draw layers ───────────── */

  // Countries load shortly after the globe is ready (needed for clicks as well as borders).
  useEffect(() => {
    if (!controller || countries) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      mark("borders", "loading");
      loadCountries()
        .then((data) => {
          if (cancelled) return;
          setCountries(data);
          mark("borders", undefined);
        })
        .catch((error) => {
          console.warn("[zarth] country data unavailable", error);
          if (!cancelled) mark("borders", "error");
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [controller, countries, mark, retryTick]);

  useEffect(() => {
    if (!controller || !countries) return;
    void controller.geo.setBorders(layers.borders ? countries : null);
    controller.geo.setCountryNames(layers.labels ? countries : null);
  }, [controller, countries, layers.borders, layers.labels]);

  useEffect(() => {
    if (!controller || !hydrated) return;
    for (const id of ITEM_LAYERS) {
      if (!layers[id]) {
        void controller.geo.setLayer(id, null);
        mark(id, undefined);
        continue;
      }
      mark(id, "loading");
      loadLayer(id)
        .then((items) => {
          if (!layersRef.current[id]) return;
          if (id === "waters") watersRef.current = items as WaterItem[];
          void controller.geo.setLayer(id, items);
          mark(id, undefined);
        })
        .catch((error) => {
          console.warn(`[zarth] layer "${id}" unavailable`, error);
          mark(id, "error");
        });
    }
  }, [controller, hydrated, layers, mark, retryTick]);

  /* ───────────── selection ───────────── */

  const linksFor = useCallback((ids: string[]) => {
    const info = countriesRef.current?.info;
    if (!info) return [];
    return ids.filter((id) => info[id]).map((id) => ({ id, name: info[id].name, flag: info[id].flag }));
  }, []);

  const clearGlobe = useCallback(() => {
    reverseAbort.current?.abort();
    if (!controller) return;
    controller.setMarker(null);
    controller.geo.highlightArea("selected", null);
    controller.geo.highlightArea("hover", null);
    void controller.geo.setFocus(null);
  }, [controller]);

  const clear = useCallback(() => {
    clearGlobe();
    setSelection(null);
  }, [clearGlobe]);

  const selectCountry = useCallback(
    async (id: string, options: { fly?: boolean } = {}) => {
      if (!controller) return;
      const data = countriesRef.current ?? (await loadCountries().catch(() => null));
      const shape = data?.byId.get(id);
      if (!data || !shape) return;
      clearGlobe();
      setSelection({ type: "country", id });
      controller.geo.highlightArea("selected", shape.polygons);
      if (options.fly !== false) {
        controller.flyToPlace({
          id: `country:${id}`, name: shape.name, subtitle: "", kind: "country",
          latitude: shape.label[0], longitude: shape.label[1], extent: shape.mainExtent, source: "globe",
        });
      }
    },
    [controller, clearGlobe],
  );

  const selectItem = useCallback(
    (item: GeoItem, options: { fly?: boolean; returnTo?: string } = {}) => {
      if (!controller) return;
      clearGlobe();
      const place: Place = {
        id: item.id, name: item.name, subtitle: "", kind: item.kind,
        latitude: item.latitude, longitude: item.longitude, extent: item.extent,
        elevation: item.elevation, population: item.population, source: "globe",
      };
      if (item.lines) controller.geo.highlightLines(item.lines);
      // The layer already labels its own items; don't print the name twice.
      const label = layersRef.current[item.layer] ? undefined : item.name;
      controller.setMarker({ latitude: item.latitude, longitude: item.longitude, label });
      if (options.fly !== false) controller.flyToPlace(place);
      setSelection({
        type: "place",
        place,
        returnTo: options.returnTo,
        typeLabel: item.type,
        description: item.description,
        countryLinks: linksFor(item.countries),
        wiki: item.kind === "river" ? { title: `${item.name} River`, alt: item.name } : { title: item.name },
        dataNote: item.layer === "landmarks" ? "ZARTH curated landmarks" : "Natural Earth (public domain)",
      });
    },
    [controller, clearGlobe, linksFor],
  );

  const selectContinent = useCallback(
    (name: string) => {
      const view = CONTINENT_VIEWS[name];
      if (!controller || !view) return;
      clearGlobe();
      setSelection({ type: "continent", name });
      controller.flyToPlace({
        id: `continent:${name}`, name, subtitle: "", kind: "continent",
        latitude: view[0], longitude: view[1], altitude: view[2], source: "globe",
      });
    },
    [controller, clearGlobe],
  );

  /** A search result or shortcut was chosen. Countries open the country card. */
  const selectPlace = useCallback(
    async (place: Place) => {
      if (!controller) return;
      searchHistory.add(place);
      const data = countriesRef.current ?? (await loadCountries().catch(() => null));
      if (place.kind === "country" && data) {
        const match = data.shapes.find((s) => {
          const info = data.info[s.id];
          return (place.countryCode && info?.iso2 === place.countryCode) || s.name.toLowerCase() === place.name.toLowerCase();
        });
        if (match) return void selectCountry(match.id);
      }
      clearGlobe();
      const here = data ? countryAt(data, place.latitude, place.longitude) : undefined;
      setSelection({ type: "place", place, countryLinks: here ? linksFor([here.id]) : [] });
      controller.setMarker({ latitude: place.latitude, longitude: place.longitude, label: place.name });
      controller.flyToPlace(place);
    },
    [controller, clearGlobe, linksFor, selectCountry],
  );

  const dropPin = useCallback(
    async (latitude: number, longitude: number) => {
      if (!controller) return;
      clearGlobe();
      const abort = new AbortController();
      reverseAbort.current = abort;
      const here = countriesRef.current ? countryAt(countriesRef.current, latitude, longitude) : undefined;
      const countryLinks = here ? linksFor([here.id]) : [];
      const base: Place = {
        id: `pin:${latitude.toFixed(4)},${longitude.toFixed(4)}`,
        name: "Dropped pin", subtitle: "", kind: "pin", latitude, longitude, source: "globe",
      };
      setSelection({ type: "place", place: base, loading: true, countryLinks });
      controller.setMarker({ latitude, longitude, pin: true });

      try {
        const zoom = reverseZoomForAltitude(controller.getSnapshot().altitude);
        const { place } = await reversePlace(latitude, longitude, zoom, abort.signal);
        if (abort.signal.aborted) return;
        setSelection({
          type: "place",
          countryLinks,
          place: place
            ? {
                ...base,
                name: place.name || base.name,
                subtitle: place.subtitle,
                country: place.country,
                countryCode: place.countryCode,
                region: place.region,
                elevation: place.elevation,
                population: place.population,
                timezone: place.timezone,
                osm: place.osm,
                source: place.source,
              }
            : base,
        });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof Error ? error.message : "Could not identify this location.";
        setSelection({ type: "place", place: base, error: message, countryLinks });
      }
    },
    [controller, clearGlobe, linksFor],
  );

  /* ───────────── pointer ───────────── */

  const handlePick = useCallback(
    async (pick: GlobePick) => {
      if (!controller) return;
      if (pick.item) return selectItem(pick.item, { fly: false });
      if (controller.getSnapshot().altitude >= PIN_ALTITUDE) {
        const data = countriesRef.current;
        const country = data ? countryAt(data, pick.latitude, pick.longitude) : undefined;
        if (country) return void selectCountry(country.id, { fly: false });
        const waters = watersRef.current ?? (await loadWaters().catch(() => null));
        watersRef.current = waters;
        const water = waters ? waterAt(waters, pick.latitude, pick.longitude) : undefined;
        if (water) return selectItem(water, { fly: false });
      }
      void dropPin(pick.latitude, pick.longitude);
    },
    [controller, dropPin, selectCountry, selectItem],
  );

  const handleHover = useCallback(
    (hover: GlobeHover | null) => {
      const tooltip = tooltipRef.current;
      if (!controller || !tooltip) return;
      let label = hover?.item?.name;
      let countryId: string | null = null;
      let shapeToShow = null;

      if (hover && !label && controller.getSnapshot().altitude >= PIN_ALTITUDE) {
        const data = countriesRef.current;
        const country = data && layersRef.current.borders ? countryAt(data, hover.latitude, hover.longitude) : undefined;
        if (country) {
          label = country.name;
          countryId = country.id;
          shapeToShow = country.polygons;
        } else if (layersRef.current.waters && watersRef.current) {
          label = waterAt(watersRef.current, hover.latitude, hover.longitude)?.name;
        }
      }
      // With the coordinate grid on, the pointer always reads out its position.
      if (hover && controller.engine.gridOn) {
        const at = `${Math.abs(hover.latitude).toFixed(3)}°${hover.latitude >= 0 ? "N" : "S"} ${Math.abs(hover.longitude).toFixed(3)}°${hover.longitude >= 0 ? "E" : "W"}`;
        label = label ? `${label} · ${at}` : at;
      }
      if (countryId === selectedCountry.current) shapeToShow = null;
      if (countryId !== hoverId.current) {
        hoverId.current = countryId;
        controller.geo.highlightArea("hover", shapeToShow);
      }

      if (!hover || !label) {
        tooltip.style.opacity = "0";
        return;
      }
      tooltip.textContent = label;
      const flip = hover.x > tooltip.parentElement!.clientWidth - 300;
      tooltip.style.transform = `translate(${hover.x + (flip ? -14 : 14)}px, ${hover.y + 14}px) translateX(${flip ? "-100%" : "0"})`;
      tooltip.style.opacity = "1";
    },
    [controller, tooltipRef],
  );

  useEffect(() => {
    if (!controller) return;
    controller.setPickHandler((pick) => void handlePick(pick));
    // Hover only makes sense with a real pointer.
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) controller.setHoverHandler(handleHover);
    return () => {
      controller.setPickHandler(null);
      controller.setHoverHandler(null);
    };
  }, [controller, handlePick, handleHover]);

  return {
    layers, status, toggleLayer, retryLayers, countries, selection,
    selectPlace, selectCountry, selectItem, selectContinent, clear,
  } as const;
}
