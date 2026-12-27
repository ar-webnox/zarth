"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { TopNav } from "@/components/layout/TopNav";
import { useFullscreen } from "@/hooks/useFullscreen";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { useSettings } from "@/hooks/useSettings";
import type { SearchBias } from "@/hooks/usePlaceSearch";
import type { GlobeController } from "@/lib/cesium/controller";
import type { LoadStatus } from "@/lib/cesium/types";
import { reversePlace } from "@/lib/geocoding/client";
import type { Place } from "@/lib/geocoding/types";
import { searchHistory } from "@/lib/places/history";
import { reverseZoomForAltitude } from "@/lib/places/format";
import { GlobeControls } from "./GlobeControls";
import { LocationPanel, type LocationSelection } from "./LocationPanel";
import { LoadingScreen } from "./LoadingScreen";
import { SettingsPanel } from "./SettingsPanel";
import { StatusBar } from "./StatusBar";

// The globe code is only needed in the browser; load it as a separate chunk.
const GlobeCanvas = dynamic(() => import("./GlobeCanvas"), { ssr: false });

const INITIAL_STATUS: LoadStatus = { phase: "engine", progress: 0.02, message: "Starting up" };

export function EarthExplorer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const creditRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const reverseAbort = useRef<AbortController | null>(null);

  const [controller, setController] = useState<GlobeController | null>(null);
  const [status, setStatus] = useState<LoadStatus>(INITIAL_STATUS);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [selection, setSelection] = useState<LocationSelection | null>(null);

  const { settings, update, reset } = useSettings();
  const fullscreen = useFullscreen(rootRef);
  const install = useInstallPrompt();

  const handleReady = useCallback((next: GlobeController | null) => {
    setController(next);
  }, []);

  const handleError = useCallback((message: string) => {
    setError(message);
    setStatus((prev) => ({ ...prev, phase: "error", message }));
  }, []);

  // Play the opening fly-in shortly after the loading screen starts to fade.
  useEffect(() => {
    if (!controller) return;
    const timer = window.setTimeout(() => controller.playIntro(), 250);
    return () => window.clearTimeout(timer);
  }, [controller]);

  // Camera centre used to bias search toward where the person is looking (only when zoomed in).
  const getBias = useCallback((): SearchBias | null => {
    const snap = controller?.getSnapshot();
    if (!snap || snap.latitude === null || snap.longitude === null || snap.altitude > 2_000_000) return null;
    return { lat: snap.latitude, lon: snap.longitude };
  }, [controller]);

  const clearSelection = useCallback(() => {
    reverseAbort.current?.abort();
    setSelection(null);
    controller?.setMarker(null);
  }, [controller]);

  const handleSelectPlace = useCallback(
    (place: Place) => {
      reverseAbort.current?.abort();
      setSettingsOpen(false);
      setMobileSearchOpen(false);
      setSelection({ place });
      searchHistory.add(place);
      controller?.setMarker({ latitude: place.latitude, longitude: place.longitude, label: place.name });
      controller?.flyToPlace(place);
    },
    [controller],
  );

  // Clicking or tapping the globe drops a pin and identifies the spot.
  const handlePick = useCallback(
    async ({ latitude, longitude }: { latitude: number; longitude: number }) => {
      if (!controller) return;
      reverseAbort.current?.abort();
      const abort = new AbortController();
      reverseAbort.current = abort;

      const base: Place = {
        id: `pin:${latitude.toFixed(4)},${longitude.toFixed(4)}`,
        name: "Dropped pin",
        subtitle: "",
        kind: "pin",
        latitude,
        longitude,
        source: "globe",
      };
      setSettingsOpen(false);
      setSelection({ place: base, loading: true });
      controller.setMarker({ latitude, longitude, pin: true });

      try {
        const zoom = reverseZoomForAltitude(controller.getSnapshot().altitude);
        const { place } = await reversePlace(latitude, longitude, zoom, abort.signal);
        if (abort.signal.aborted) return;
        if (!place) return setSelection({ place: base });
        setSelection({
          place: {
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
          },
        });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof Error ? error.message : "Could not identify this location.";
        setSelection({ place: base, error: message });
      }
    },
    [controller],
  );

  useEffect(() => {
    if (!controller) return;
    controller.setPickHandler((pick) => void handlePick(pick));
    return () => controller.setPickHandler(null);
  }, [controller, handlePick]);

  const flyToSelection = useCallback(
    (place: Place) => {
      if (place.kind === "pin") controller?.flyToCoordinate(place.latitude, place.longitude, 20_000);
      else controller?.flyToPlace(place);
    },
    [controller],
  );

  const focusSearch = useCallback(() => {
    if (window.matchMedia("(min-width: 768px)").matches) searchInputRef.current?.focus();
    else setMobileSearchOpen(true);
  }, []);

  // Keyboard shortcuts: / or Ctrl/Cmd+K search, + - zoom, H home, N north, T tilt, [ ] rotate.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
        return;
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey || !controller) return;
      switch (event.key) {
        case "/":
          event.preventDefault();
          focusSearch();
          break;
        case "+":
        case "=":
          controller.zoomIn();
          break;
        case "-":
        case "_":
          controller.zoomOut();
          break;
        case "h":
        case "H":
          controller.flyHome();
          break;
        case "n":
        case "N":
          controller.resetNorth();
          break;
        case "t":
        case "T":
          controller.toggleTilt();
          break;
        case "[":
          controller.rotateBy(-15);
          break;
        case "]":
          controller.rotateBy(15);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller, focusSearch]);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const toggleSettings = useCallback(() => setSettingsOpen((open) => !open), []);
  const openSettings = useCallback(() => setSettingsOpen(true), []);

  return (
    <div ref={rootRef} className="relative h-dvh w-full overflow-hidden bg-abyss">
      <GlobeCanvas
        settings={settings}
        creditRef={creditRef}
        onStatus={setStatus}
        onReady={handleReady}
        onError={handleError}
      />

      <TopNav
        canInstall={install.canInstall}
        onInstall={install.install}
        onOpenSettings={openSettings}
        onSelectPlace={handleSelectPlace}
        getBias={getBias}
        searchInputRef={searchInputRef}
        mobileSearchOpen={mobileSearchOpen}
        onMobileSearchOpenChange={setMobileSearchOpen}
      />

      <GlobeControls
        controller={controller}
        fullscreen={fullscreen}
        settingsOpen={settingsOpen}
        settingsButtonRef={settingsButtonRef}
        onToggleSettings={toggleSettings}
      />

      {selection && (
        <LocationPanel
          selection={selection}
          hiddenOnMobile={settingsOpen}
          onFlyHere={flyToSelection}
          onClose={clearSelection}
        />
      )}

      <StatusBar controller={controller} creditRef={creditRef} />

      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        canInstall={install.canInstall}
        returnFocusRef={settingsButtonRef}
        onChange={update}
        onReset={reset}
        onInstall={install.install}
        onClose={closeSettings}
      />

      <LoadingScreen status={status} error={error} />
    </div>
  );
}
