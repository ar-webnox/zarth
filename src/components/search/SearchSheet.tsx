"use client";

import { useEffect } from "react";
import { SearchBar } from "@/components/layout/SearchBar";
import type { SearchBias } from "@/hooks/usePlaceSearch";
import type { Place } from "@/lib/geocoding/types";

interface SearchSheetProps {
  onSelect: (place: Place) => void;
  onClose: () => void;
  getBias?: () => SearchBias | null;
}

/** Full-screen search for phones: big touch targets, keyboard-friendly, results fill the screen. */
export function SearchSheet({ onSelect, onClose, getBias }: SearchSheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Search places" className="fixed inset-0 z-[60] animate-fade-in bg-abyss/95 backdrop-blur-xl md:hidden">
      <SearchBar variant="sheet" autoFocus onSelect={onSelect} onClose={onClose} getBias={getBias} />
    </div>
  );
}
