"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GeocodeError, searchPlaces } from "@/lib/geocoding/client";
import type { GeocodeResponse, Place } from "@/lib/geocoding/types";
import { matchFeatured } from "@/lib/places/featured";

export type SearchStatus = "idle" | "loading" | "success" | "error";

export interface SearchBias {
  lat: number;
  lon: number;
}

export interface PlaceSearchState {
  query: string;
  setQuery: (value: string) => void;
  status: SearchStatus;
  /** Remote results when available, otherwise matching featured places. */
  results: Place[];
  /** True when `results` came from the built-in list because the service failed. */
  isLocalFallback: boolean;
  provider: GeocodeResponse["provider"] | null;
  usedFallbackProvider: boolean;
  error: { message: string; kind: GeocodeError["kind"]; retryIn: number | null } | null;
  /** Run an explicit search now (Enter key) instead of waiting for the debounce. */
  submit: () => void;
  retry: () => void;
  reset: () => void;
}

const DEBOUNCE_MS = 260;
const MIN_CHARS = 2;
const MAX_AUTO_RETRY_SECONDS = 30;

/**
 * Debounced, cancellable place search with a session cache, rate-limit back-off
 * and an offline-friendly fallback to the featured places.
 */
export function usePlaceSearch(getBias?: () => SearchBias | null): PlaceSearchState {
  const [query, setQueryState] = useState("");
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [remote, setRemote] = useState<GeocodeResponse | null>(null);
  const [error, setError] = useState<PlaceSearchState["error"]>(null);

  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cacheRef = useRef(new Map<string, GeocodeResponse>());
  const queryRef = useRef(query);
  queryRef.current = query;
  const biasRef = useRef(getBias);
  biasRef.current = getBias;

  const clearTimers = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (retryRef.current) clearTimeout(retryRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);
    debounceRef.current = retryRef.current = null;
    countdownRef.current = null;
  }, []);

  const run = useCallback(
    async (text: string, mode: "suggest" | "search", autoRetried = false) => {
      const q = text.trim();
      abortRef.current?.abort();
      if (q.length < MIN_CHARS) return;

      const controller = new AbortController();
      abortRef.current = controller;

      const cacheKey = `${mode}|${q.toLowerCase()}`;
      const hit = cacheRef.current.get(cacheKey);
      if (hit) {
        setRemote(hit);
        setError(null);
        setStatus("success");
        return;
      }

      setStatus("loading");
      setError(null);
      try {
        const bias = biasRef.current?.() ?? null;
        const response = await searchPlaces(q, { mode, lat: bias?.lat, lon: bias?.lon, signal: controller.signal });
        if (controller.signal.aborted) return;
        cacheRef.current.set(cacheKey, response);
        setRemote(response);
        setStatus("success");
      } catch (e) {
        if (controller.signal.aborted) return;
        const err = e instanceof GeocodeError ? e : new GeocodeError("unavailable", "Search is temporarily unavailable.");
        if (err.kind === "aborted") return;
        setRemote(null);
        setStatus("error");

        // Rate limited: tell the person and retry once automatically.
        const wait = err.retryAfter;
        if (err.kind === "rate_limited" && wait !== undefined && wait <= MAX_AUTO_RETRY_SECONDS && !autoRetried) {
          let left = Math.max(1, Math.ceil(wait));
          setError({ message: err.message, kind: err.kind, retryIn: left });
          countdownRef.current = setInterval(() => {
            left -= 1;
            setError((cur) => (cur ? { ...cur, retryIn: Math.max(left, 0) } : cur));
          }, 1000);
          retryRef.current = setTimeout(() => {
            if (countdownRef.current) clearInterval(countdownRef.current);
            countdownRef.current = null;
            if (queryRef.current.trim() === q) void run(q, mode, true);
          }, left * 1000);
        } else {
          setError({ message: err.message, kind: err.kind, retryIn: null });
        }
      }
    },
    [],
  );

  const setQuery = useCallback(
    (value: string) => {
      setQueryState(value);
      clearTimers();
      abortRef.current?.abort();
      const q = value.trim();
      if (q.length < MIN_CHARS) {
        setStatus("idle");
        setRemote(null);
        setError(null);
        return;
      }
      setStatus("loading");
      setError(null);
      debounceRef.current = setTimeout(() => void run(q, "suggest"), DEBOUNCE_MS);
    },
    [clearTimers, run],
  );

  const submit = useCallback(() => {
    clearTimers();
    void run(queryRef.current, "search");
  }, [clearTimers, run]);

  const retry = useCallback(() => {
    clearTimers();
    void run(queryRef.current, "suggest");
  }, [clearTimers, run]);

  const reset = useCallback(() => {
    clearTimers();
    abortRef.current?.abort();
    setQueryState("");
    setStatus("idle");
    setRemote(null);
    setError(null);
  }, [clearTimers]);

  // Retry automatically when the connection comes back.
  useEffect(() => {
    const onOnline = () => {
      if (queryRef.current.trim().length >= MIN_CHARS) void run(queryRef.current, "suggest");
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [run]);

  useEffect(
    () => () => {
      clearTimers();
      abortRef.current?.abort();
    },
    [clearTimers],
  );

  const local = useMemo(() => (query.trim().length >= 1 ? matchFeatured(query) : []), [query]);
  const isLocalFallback = status === "error";
  // While the network answer is pending (or unavailable) show matching featured places so typing always feels instant.
  const results = status === "success" && remote ? remote.places : status === "loading" || isLocalFallback ? local : [];

  return {
    query,
    setQuery,
    status,
    results,
    isLocalFallback,
    provider: remote?.provider ?? null,
    usedFallbackProvider: remote?.fallback ?? false,
    error,
    submit,
    retry,
    reset,
  };
}
