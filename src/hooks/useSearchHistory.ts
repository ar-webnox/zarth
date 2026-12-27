"use client";

import { useSyncExternalStore } from "react";
import { searchHistory } from "@/lib/places/history";

export function useSearchHistory() {
  const items = useSyncExternalStore(searchHistory.subscribe, searchHistory.getSnapshot, searchHistory.getServerSnapshot);
  return { items, add: searchHistory.add, remove: searchHistory.remove, clear: searchHistory.clear } as const;
}
