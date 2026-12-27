"use client";

import { History, LoaderCircle, RefreshCw, TriangleAlert, WifiOff, X } from "lucide-react";
import type { PlaceSearchState } from "@/hooks/usePlaceSearch";
import { cn } from "@/lib/cn";
import { PROVIDER_ATTRIBUTION, type Place } from "@/lib/geocoding/types";
import { FEATURED } from "@/lib/places/featured";
import { KIND_LABEL } from "@/lib/places/format";
import { PlaceIcon } from "./PlaceIcon";

interface SearchResultsProps {
  state: PlaceSearchState;
  history: { items: readonly Place[]; remove: (id: string) => void; clear: () => void };
  options: readonly Place[];
  activeIndex: number;
  listboxId: string;
  onActiveChange: (index: number) => void;
  onSelect: (place: Place) => void;
}

export const optionId = (listboxId: string, index: number) => `${listboxId}-opt-${index}`;

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (q.length < 1 || !text.toLowerCase().startsWith(q.toLowerCase())) return <>{text}</>;
  return (
    <>
      <span className="font-semibold text-teal-soft">{text.slice(0, q.length)}</span>
      {text.slice(q.length)}
    </>
  );
}

function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pb-1 pt-3">
      <h3 className="text-xs font-medium text-fog">{children}</h3>
      {action}
    </div>
  );
}

function ExploreChips({ onSelect }: { onSelect: (place: Place) => void }) {
  const groups = [
    { title: "Countries", places: FEATURED.countries.slice(0, 10) },
    { title: "Cities", places: FEATURED.cities.slice(0, 8) },
    { title: "Landmarks", places: FEATURED.landmarks },
  ];
  return (
    <>
      {groups.map((group) => (
        <section key={group.title} aria-label={`Explore ${group.title.toLowerCase()}`}>
          <SectionLabel>{group.title}</SectionLabel>
          <div className="flex flex-wrap gap-1.5 px-3 pb-1">
            {group.places.map((place) => (
              <button
                key={place.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSelect(place)}
                className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-mist transition hover:border-teal/40 hover:bg-teal/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
              >
                {place.name}
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-1 px-2 py-2" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="size-9 animate-pulse rounded-xl bg-white/[0.06]" />
          <span className="grid flex-1 gap-1.5">
            <span className="h-3 w-2/5 animate-pulse rounded bg-white/[0.08]" />
            <span className="h-2.5 w-3/5 animate-pulse rounded bg-white/[0.05]" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function SearchResults({ state, history, options, activeIndex, listboxId, onActiveChange, onSelect }: SearchResultsProps) {
  const typing = state.query.trim().length >= 2;
  const showHistory = !typing && history.items.length > 0;
  const noResults = typing && state.status === "success" && options.length === 0;
  const showSkeleton = typing && state.status === "loading" && options.length === 0;

  const attribution = state.provider ? PROVIDER_ATTRIBUTION[state.provider] : null;

  return (
    <div className="min-w-0 pb-1">
      {state.status === "error" && state.error && (
        <div
          role="alert"
          className="mx-2 mt-2 flex items-start gap-3 rounded-xl border border-gold/25 bg-gold/[0.07] p-3 text-sm text-mist"
        >
          {state.error.kind === "offline" ? (
            <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-gold" />
          ) : (
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-gold" />
          )}
          <div className="min-w-0 flex-1">
            <p className="break-words">
              {state.error.kind === "rate_limited" && state.error.retryIn !== null
                ? `Too many searches. Trying again in ${state.error.retryIn}s.`
                : state.error.kind === "offline"
                  ? "You're offline. Showing popular places only."
                  : `${state.error.message} Showing popular places that match.`}
            </p>
            {state.error.kind !== "offline" && state.error.retryIn === null && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={state.retry}
                className="mt-2 inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm text-mist transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
              >
                <RefreshCw aria-hidden="true" className="size-3.5" />
                Try again
              </button>
            )}
          </div>
        </div>
      )}

      {state.usedFallbackProvider && state.status === "success" && (
        <p className="px-4 pt-3 text-xs text-fog">Using a backup search service. Results may be less detailed.</p>
      )}

      {showHistory && (
        <SectionLabel
          action={
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={history.clear}
              className="rounded-md px-1.5 py-0.5 text-xs text-fog transition hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
            >
              Clear history
            </button>
          }
        >
          Recent
        </SectionLabel>
      )}

      {typing && state.status === "loading" && options.length > 0 && (
        <p className="flex items-center gap-2 px-4 pt-3 text-xs text-fog">
          <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> Searching worldwide…
        </p>
      )}

      {showSkeleton && <Skeleton />}

      {options.length > 0 && (
        <ul id={listboxId} role="listbox" aria-label={showHistory ? "Recent places" : "Places"} className="grid gap-0.5 px-2 pt-1">
          {options.map((place, index) => {
            const active = index === activeIndex;
            return (
              <li key={place.id} role="presentation" className="relative">
                <div
                  id={optionId(listboxId, index)}
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => onActiveChange(index)}
                  onClick={() => onSelect(place)}
                  className={cn(
                    "flex min-w-0 cursor-pointer items-center gap-3 rounded-xl py-2 pl-2 transition-colors",
                    showHistory ? "pr-11" : "pr-3",
                    active ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                  )}
                >
                  {showHistory ? (
                    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-fog">
                      <History className="size-[18px]" />
                    </span>
                  ) : (
                    <PlaceIcon kind={place.kind} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-mist">
                      {showHistory ? place.name : <Highlight text={place.name} query={state.query} />}
                    </span>
                    <span className="block truncate text-xs text-fog">{place.subtitle || KIND_LABEL[place.kind]}</span>
                  </span>
                  {place.subtitle && (
                    <span className="hidden shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[11px] text-fog sm:inline">
                      {KIND_LABEL[place.kind]}
                    </span>
                  )}
                </div>
                {showHistory && (
                  <button
                    type="button"
                    aria-label={`Remove ${place.name} from history`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => history.remove(place.id)}
                    className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-fog transition hover:bg-white/[0.08] hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {noResults && (
        <p className="px-4 py-5 text-sm text-fog">
          No places found for <span className="text-mist">“{state.query.trim()}”</span>. Check the spelling or try a broader name.
        </p>
      )}

      {!typing && <ExploreChips onSelect={onSelect} />}

      <p className="px-4 pb-1.5 pt-3 text-[11px] leading-snug text-fog/90">
        {attribution && state.status === "success" ? (
          <>
            Results from{" "}
            <a href={attribution.href} target="_blank" rel="noopener noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-mist">
              {attribution.label}
            </a>
          </>
        ) : (
          <>
            Place search uses{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-mist">
              OpenStreetMap
            </a>{" "}
            data.
          </>
        )}
      </p>
    </div>
  );
}
