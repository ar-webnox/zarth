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
import type { Place } from "@/lib/geocoding/types";
import type { GeoItem } from "@/lib/geo/types";
import { useGeoExplorer } from "@/hooks/useGeoExplorer";
import { ContinentCard } from "@/components/geo/ContinentCard";
import { CountryCard } from "@/components/geo/CountryCard";
import { LayersPanel } from "@/components/geo/LayersPanel";
import { ViewPanel } from "@/components/view/ViewPanel";
import { useViewOptions } from "@/hooks/useViewOptions";
import { GlobeControls } from "./GlobeControls";
import { LocationPanel } from "./LocationPanel";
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
  const layersButtonRef = useRef<HTMLButtonElement>(null);
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const [controller, setController] = useState<GlobeController | null>(null);
  const [status, setStatus] = useState<LoadStatus>(INITIAL_STATUS);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);

  const { settings, update, reset } = useSettings();
  const fullscreen = useFullscreen(rootRef);
  const install = useInstallPrompt();
  const explorer = useGeoExplorer(controller, tooltipRef);
  const viewControls = useViewOptions(controller);
  const { selection, countries, selectPlace, selectCountry, selectItem, selectContinent, clear } = explorer;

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

  const handleSelectPlace = useCallback(
    (place: Place) => {
      setSettingsOpen(false);
      setLayersOpen(false);
      setViewOpen(false);
      setMobileSearchOpen(false);
      void selectPlace(place);
    },
    [selectPlace],
  );

  const flyToSelection = useCallback(
    (place: Place) => {
      if (place.kind === "pin") controller?.flyToCoordinate(place.latitude, place.longitude, 20_000);
      else controller?.flyToPlace(place);
    },
    [controller],
  );

  // A new selection takes over from any open tool panel.
  useEffect(() => {
    if (!selection) return;
    setSettingsOpen(false);
    setLayersOpen(false);
    setViewOpen(false);
  }, [selection]);

  const flyToCountry = useCallback((id: string) => void selectCountry(id), [selectCountry]);
  const openItem = useCallback((item: GeoItem, returnTo: string) => selectItem(item, { returnTo }), [selectItem]);
  const focusItems = useCallback((items: GeoItem[]) => void controller?.geo.setFocus(items), [controller]);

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
  const toggleSettings = useCallback(() => {
    setLayersOpen(false);
    setViewOpen(false);
    setSettingsOpen((open) => !open);
  }, []);
  const toggleLayers = useCallback(() => {
    setSettingsOpen(false);
    setLayersOpen((open) => !open);
  }, []);
  const closeLayers = useCallback(() => setLayersOpen(false), []);
  const closeView = useCallback(() => setViewOpen(false), []);
  const toggleView = useCallback(() => {
    setSettingsOpen(false);
    setLayersOpen(false);
    setViewOpen((open) => !open);
  }, []);
  const openSettings = useCallback(() => {
    setLayersOpen(false);
    setViewOpen(false);
    setSettingsOpen(true);
  }, []);

  return (
    <div
      ref={rootRef}
      className={`relative h-dvh w-full overflow-hidden bg-abyss ${["streets", "terrain", "topo"].includes(viewControls.view.style) ? "light-basemap" : ""}`}
    >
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
        layersOpen={layersOpen}
        layersButtonRef={layersButtonRef}
        onToggleLayers={toggleLayers}
        viewOpen={viewOpen}
        viewButtonRef={viewButtonRef}
        onToggleView={toggleView}
      />

      {selection?.type === "place" && (
        <LocationPanel
          selection={selection}
          hiddenOnMobile={settingsOpen || layersOpen || viewOpen}
          onFlyHere={flyToSelection}
          onOpenCountry={flyToCountry}
          onBack={selection.returnTo ? () => void selectCountry(selection.returnTo!, { fly: false }) : undefined}
          onClose={clear}
        />
      )}
      {selection?.type === "country" && countries && (
        <CountryCard
          countries={countries}
          id={selection.id}
          hiddenOnMobile={settingsOpen || layersOpen || viewOpen}
          onClose={clear}
          onFly={flyToCountry}
          onSelectItem={openItem}
          onSelectCountry={flyToCountry}
          onSelectContinent={selectContinent}
          onFocusItems={focusItems}
        />
      )}
      {selection?.type === "continent" && (
        <ContinentCard
          name={selection.name}
          countries={countries}
          hiddenOnMobile={settingsOpen || layersOpen || viewOpen}
          onSelectCountry={flyToCountry}
          onClose={clear}
        />
      )}

      <ViewPanel
        open={viewOpen}
        controls={viewControls}
        settings={settings}
        onSettings={update}
        returnFocusRef={viewButtonRef}
        onClose={closeView}
      />

      <LayersPanel
        open={layersOpen}
        layers={explorer.layers}
        status={explorer.status}
        returnFocusRef={layersButtonRef}
        onToggle={explorer.toggleLayer}
        onRetry={explorer.retryLayers}
        onContinent={selectContinent}
        onClose={closeLayers}
      />

      {/* Name of whatever is under the mouse; positioned imperatively to avoid re-renders. */}
      <div
        ref={tooltipRef}
        aria-hidden="true"
        className="glass pointer-events-none absolute left-0 top-0 z-10 max-w-[18rem] truncate rounded-lg px-2.5 py-1.5 text-sm text-mist opacity-0 transition-opacity"
      />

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
