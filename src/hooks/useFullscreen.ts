"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

interface FullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/** Fullscreen state + toggle for an element. `supported` is false where the API is unavailable (e.g. iPhone Safari). */
export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const doc = document as FullscreenDocument;
    const read = () => setActive(Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement));
    setSupported(Boolean(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled));
    read();
    document.addEventListener("fullscreenchange", read);
    document.addEventListener("webkitfullscreenchange", read);
    return () => {
      document.removeEventListener("fullscreenchange", read);
      document.removeEventListener("webkitfullscreenchange", read);
    };
  }, []);

  const toggle = useCallback(async () => {
    const doc = document as FullscreenDocument;
    const el = target.current as FullscreenElement | null;
    try {
      if (doc.fullscreenElement ?? doc.webkitFullscreenElement) {
        await (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
      } else if (el) {
        await (el.requestFullscreen?.({ navigationUI: "hide" }) ?? el.webkitRequestFullscreen?.());
      }
    } catch (error) {
      console.warn("[zarth] Fullscreen request was rejected", error);
    }
  }, [target]);

  return { supported, active, toggle } as const;
}
