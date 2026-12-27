"use client";

import { Download, Menu, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Logo } from "@/components/brand/Logo";
import { SearchSheet } from "@/components/search/SearchSheet";
import { IconButton } from "@/components/ui/IconButton";
import type { SearchBias } from "@/hooks/usePlaceSearch";
import type { Place } from "@/lib/geocoding/types";
import { siteConfig } from "@/lib/config";
import { SearchBar } from "./SearchBar";

interface TopNavProps {
  canInstall: boolean;
  onInstall: () => void;
  onOpenSettings: () => void;
  onSelectPlace: (place: Place) => void;
  getBias?: () => SearchBias | null;
  /** Desktop search field, so a keyboard shortcut can focus it. */
  searchInputRef: RefObject<HTMLInputElement | null>;
  /** Phone search sheet (owned by the parent so shortcuts can open it). */
  mobileSearchOpen: boolean;
  onMobileSearchOpenChange: (open: boolean) => void;
}

export function TopNav({
  canInstall,
  onInstall,
  onOpenSettings,
  onSelectPlace,
  getBias,
  searchInputRef,
  mobileSearchOpen,
  onMobileSearchOpenChange,
}: TopNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const wasSearchOpen = useRef(false);

  // Give focus back to the search button when the phone sheet closes.
  useEffect(() => {
    if (mobileSearchOpen) wasSearchOpen.current = true;
    else if (wasSearchOpen.current) {
      wasSearchOpen.current = false;
      searchTrigger.current?.focus({ preventScroll: true });
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
      <div className="glass pointer-events-auto mx-auto grid h-14 max-w-[1600px] grid-cols-[1fr_auto] items-center gap-3 rounded-2xl pl-3.5 pr-1.5 md:grid-cols-[1fr_minmax(0,34rem)_1fr] sm:pl-4">
        <Link
          href="/"
          aria-label={`${siteConfig.name} ${siteConfig.tagline} – home`}
          className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          <Logo height={32} />
          <span aria-hidden="true" className="hidden h-5 w-px bg-white/15 lg:block" />
          <span className="hidden text-sm text-fog lg:inline">{siteConfig.tagline}</span>
        </Link>

        <div className="hidden md:block">
          <SearchBar onSelect={onSelectPlace} getBias={getBias} inputRef={searchInputRef} />
        </div>

        <div className="flex items-center justify-end gap-1">
          {canInstall && (
            <button
              type="button"
              onClick={onInstall}
              className="hidden h-10 items-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3.5 text-sm font-medium text-gold-soft transition hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 md:inline-flex"
            >
              <Download aria-hidden="true" className="size-4" />
              Install {siteConfig.name}
            </button>
          )}
          <span className="md:hidden">
            <IconButton
              ref={searchTrigger}
              label="Search places"
              tooltipSide="bottom"
              hideTooltip
              onClick={() => {
                setMenuOpen(false);
                onMobileSearchOpenChange(true);
              }}
            >
              <Search className="size-5" />
            </IconButton>
          </span>
          <span className="md:hidden">
            <IconButton
              label={menuOpen ? "Close menu" : "Open menu"}
              tooltipSide="bottom"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              className="[@media(hover:hover)]:hover:bg-transparent"
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </IconButton>
          </span>
        </div>
      </div>

      {menuOpen && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setMenuOpen(false)}
            className="pointer-events-auto fixed inset-0 z-[-1] cursor-default"
          />
          <nav
            id="mobile-menu"
            aria-label="Menu"
            className="glass pointer-events-auto mx-auto mt-2 max-w-[1600px] animate-sheet-in rounded-2xl p-3 md:hidden"
          >
            <ul className="grid gap-1">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-mist transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
                >
                  <SlidersHorizontal aria-hidden="true" className="size-4 text-teal-soft" />
                  Globe settings
                </button>
              </li>
              {canInstall && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onInstall();
                    }}
                    className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-gold-soft transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                  >
                    <Download aria-hidden="true" className="size-4" />
                    Install {siteConfig.name}
                  </button>
                </li>
              )}
            </ul>
          </nav>
        </>
      )}

      {mobileSearchOpen && (
        <div className="pointer-events-auto">
          <SearchSheet
            getBias={getBias}
            onClose={() => onMobileSearchOpenChange(false)}
            onSelect={(place) => {
              onMobileSearchOpenChange(false);
              onSelectPlace(place);
            }}
          />
        </div>
      )}
    </header>
  );
}
