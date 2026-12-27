"use client";

import { ArrowLeft, LoaderCircle, Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { SearchResults, optionId } from "@/components/search/SearchResults";
import { useSearchHistory } from "@/hooks/useSearchHistory";
import { usePlaceSearch, type SearchBias } from "@/hooks/usePlaceSearch";
import { cn } from "@/lib/cn";
import type { Place } from "@/lib/geocoding/types";

interface SearchBarProps {
  className?: string;
  /** `inline` = field with a dropdown (desktop). `sheet` = full-height mobile search with results below the field. */
  variant?: "inline" | "sheet";
  onSelect: (place: Place) => void;
  /** Camera centre used to bias results toward where the person is looking. */
  getBias?: () => SearchBias | null;
  inputRef?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  /** Sheet only: renders a back button that calls this. */
  onClose?: () => void;
}

/**
 * Global place search: debounced autocomplete, keyboard navigation (combobox pattern),
 * recent places and quick "explore" shortcuts. Mobile uses the `sheet` variant.
 */
export function SearchBar({ className, variant = "inline", onSelect, getBias, inputRef, autoFocus, onClose }: SearchBarProps) {
  const search = usePlaceSearch(getBias);
  const history = useSearchHistory();
  const listboxId = useId();
  const localInputRef = useRef<HTMLInputElement>(null);
  const input = inputRef ?? localInputRef;
  const rootRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const pendingPick = useRef(false);

  const typing = search.query.trim().length >= 2;
  const options: readonly Place[] = useMemo(() => (typing ? search.results : history.items), [typing, search.results, history.items]);
  const isSheet = variant === "sheet";
  const showPanel = isSheet || open;

  // Reset keyboard selection whenever the list changes.
  useEffect(() => setActiveIndex(-1), [options]);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus, input]);

  // Close the dropdown on outside click.
  useEffect(() => {
    if (isSheet || !open) return;
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [isSheet, open]);

  const choose = useCallback(
    (place: Place) => {
      pendingPick.current = false;
      setOpen(false);
      search.reset();
      input.current?.blur();
      onSelect(place);
    },
    [input, onSelect, search],
  );

  // After an explicit Enter-search, pick the first result as soon as it arrives.
  useEffect(() => {
    if (!pendingPick.current) return;
    if (search.status === "success" || search.status === "error") {
      pendingPick.current = false;
      if (search.results[0]) choose(search.results[0]);
    }
  }, [search.status, search.results, choose]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setOpen(true);
        if (options.length) setActiveIndex((i) => (i + 1) % options.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (options.length) setActiveIndex((i) => (i <= 0 ? options.length - 1 : i - 1));
        break;
      case "Enter": {
        event.preventDefault();
        const active = options[activeIndex];
        if (active) return choose(active);
        if (!typing) return;
        if (search.status === "success" && options[0]) return choose(options[0]);
        pendingPick.current = true;
        search.submit();
        break;
      }
      case "Escape":
        if (isSheet) {
          event.preventDefault();
          onClose?.();
        } else if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        } else if (search.query) {
          event.preventDefault();
          search.reset();
        } else {
          input.current?.blur();
        }
        break;
    }
  };

  const busy = search.status === "loading" && typing;

  const field = (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fog" />
      <input
        ref={input}
        type="search"
        name="q"
        role="combobox"
        aria-expanded={showPanel && options.length > 0}
        aria-controls={options.length > 0 ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? optionId(listboxId, activeIndex) : undefined}
        aria-label="Search places, cities and countries"
        value={search.query}
        onChange={(event) => {
          search.setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        inputMode="search"
        placeholder="Search countries, cities, landmarks"
        className={cn(
          "w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-20 text-mist outline-none transition",
          "placeholder:text-fog/80 focus:border-teal/50 focus:bg-white/[0.06] focus:ring-2 focus:ring-teal/30",
          // 16px on touch devices stops iOS from zooming the page when the field is focused.
          isSheet ? "h-12 text-base" : "h-10 text-base md:text-sm",
          "[&::-webkit-search-cancel-button]:hidden",
        )}
      />
      <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {busy && <LoaderCircle aria-label="Searching" className="size-4 animate-spin text-teal-soft" />}
        {search.query && (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              search.reset();
              input.current?.focus();
            }}
            className="grid size-8 place-items-center rounded-lg text-fog transition hover:bg-white/[0.08] hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
    </div>
  );

  const results = (
    <SearchResults
      state={search}
      history={history}
      options={options}
      activeIndex={activeIndex}
      listboxId={listboxId}
      onActiveChange={setActiveIndex}
      onSelect={choose}
    />
  );

  if (isSheet) {
    return (
      <div ref={rootRef} className={cn("flex h-full min-h-0 w-full flex-col", className)}>
        <form
          role="search"
          onSubmit={(e) => e.preventDefault()}
          className="flex items-center gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]"
        >
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="grid size-12 shrink-0 place-items-center rounded-xl text-mist transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </button>
          {field}
        </form>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">{results}</div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        {field}
      </form>
      {showPanel && (
        <div className="glass absolute inset-x-0 top-full z-50 mt-2 max-h-[min(70dvh,30rem)] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl">
          {results}
        </div>
      )}
    </div>
  );
}
