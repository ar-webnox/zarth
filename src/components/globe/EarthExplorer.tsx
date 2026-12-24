"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { TopNav } from "@/components/layout/TopNav";
import { useFullscreen } from "@/hooks/useFullscreen";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { useSettings } from "@/hooks/useSettings";
import type { GlobeController } from "@/lib/cesium/controller";
import type { LoadStatus } from "@/lib/cesium/types";
import { GlobeControls } from "./GlobeControls";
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

  const [controller, setController] = useState<GlobeController | null>(null);
  const [status, setStatus] = useState<LoadStatus>(INITIAL_STATUS);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

      <TopNav canInstall={install.canInstall} onInstall={install.install} onOpenSettings={openSettings} />

      <GlobeControls
        controller={controller}
        fullscreen={fullscreen}
        settingsOpen={settingsOpen}
        settingsButtonRef={settingsButtonRef}
        onToggleSettings={toggleSettings}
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
