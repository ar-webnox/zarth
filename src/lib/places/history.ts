import type { Place } from "@/lib/geocoding/types";

/**
 * Search history: the last places a person actually flew to, kept in localStorage.
 * Exposed as a tiny external store so every search surface (desktop field, mobile
 * sheet) shows the same list without prop drilling.
 */

const KEY = "zarth:search-history:v1";
const MAX_ITEMS = 8;

const EMPTY: readonly Place[] = Object.freeze([]);
let items: readonly Place[] = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

const isPlace = (v: unknown): v is Place => {
  const p = v as Partial<Place> | null;
  return (
    !!p &&
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.kind === "string" &&
    typeof p.latitude === "number" &&
    typeof p.longitude === "number" &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180
  );
};

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) items = parsed.filter(isPlace).slice(0, MAX_ITEMS);
  } catch {
    items = EMPTY;
  }
}

function commit(next: readonly Place[]) {
  items = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode or quota: history just won't persist */
  }
  listeners.forEach((l) => l());
}

export const searchHistory = {
  subscribe(listener: () => void) {
    load();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): readonly Place[] {
    load();
    return items;
  },
  getServerSnapshot(): readonly Place[] {
    return EMPTY;
  },
  add(place: Place) {
    load();
    // Pins and featured shortcuts are not "searches"; keep real results only.
    if (place.kind === "pin" || place.source === "globe") return;
    const { id } = place;
    commit([place, ...items.filter((p) => p.id !== id)].slice(0, MAX_ITEMS));
  },
  remove(id: string) {
    load();
    commit(items.filter((p) => p.id !== id));
  },
  clear() {
    load();
    commit(EMPTY);
  },
};
