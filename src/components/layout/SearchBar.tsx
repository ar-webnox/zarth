"use client";

import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { cn } from "@/lib/cn";

interface SearchBarProps {
  className?: string;
  /**
   * Stage 2 integration point. While `disabled` is true (Stage 1) the field is a
   * visible, inert placeholder. Stage 2 passes `disabled={false}` plus `onSearch`.
   */
  disabled?: boolean;
  onSearch?: (query: string) => void;
}

export function SearchBar({ className, disabled = true, onSearch }: SearchBarProps) {
  const [query, setQuery] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!disabled && trimmed) onSearch?.(trimmed);
  };

  return (
    <form role="search" onSubmit={submit} className={cn("relative w-full", className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fog" />
      <input
        type="search"
        name="q"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        placeholder="Search places"
        aria-label={disabled ? "Search places (arrives in the next release)" : "Search places"}
        className={cn(
          "h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-28 text-sm text-mist outline-none transition",
          "placeholder:text-fog/80 focus:border-teal/50 focus:bg-white/[0.06] focus:ring-2 focus:ring-teal/30",
          "disabled:cursor-not-allowed",
        )}
      />
      {disabled && (
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-gold/25 bg-gold/10 px-2 py-0.5 text-xs text-gold-soft">
          Coming soon
        </span>
      )}
    </form>
  );
}
