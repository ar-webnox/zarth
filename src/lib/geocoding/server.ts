import "server-only";
import { parseNominatim, parseNominatimOne, parseOpenMeteo, parsePhoton } from "./normalize";
import type { GeocodeMode, GeocodeResponse, Place, ReverseResponse } from "./types";

/**
 * Server-side geocoding gateway.
 *
 * Why a server route instead of calling providers from the browser?
 *  - one place to enforce rate limits, caching and per-provider usage policies
 *  - a proper identifying User-Agent (Nominatim requires one)
 *  - provider URLs and any future API keys never reach the client bundle
 *
 * No API key is needed for the default providers. Should you add a keyed provider
 * later, read its key from a server-only variable (never one starting NEXT_PUBLIC_).
 */

type ProviderId = GeocodeResponse["provider"];

const env = process.env;
const endpoints = {
  photon: (env.PHOTON_URL || "https://photon.komoot.io").replace(/\/$/, ""),
  nominatim: (env.NOMINATIM_URL || "https://nominatim.openstreetmap.org").replace(/\/$/, ""),
  "open-meteo": (env.OPEN_METEO_GEOCODING_URL || "https://geocoding-api.open-meteo.com").replace(/\/$/, ""),
};

const ENABLED: ProviderId[] = (env.GEOCODER_PROVIDERS || "photon,nominatim,open-meteo")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter((s): s is ProviderId => s === "photon" || s === "nominatim" || s === "open-meteo");

const USER_AGENT = `ZARTH-EarthExplorer/0.2 (${env.NEXT_PUBLIC_SITE_URL || "https://localhost"}${
  env.GEOCODER_CONTACT_EMAIL ? `; ${env.GEOCODER_CONTACT_EMAIL}` : ""
})`;

const TIMEOUT_MS = 6_000;
const PHOTON_LANGS = new Set(["en", "de", "fr", "it"]);

/* ───────────────────────── errors ───────────────────────── */

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export class AllProvidersFailed extends Error {
  constructor(readonly retryAfter?: number) {
    super("All geocoding providers are unavailable.");
  }
}

/* ───────────────────────── cache ───────────────────────── */

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 500;
const cache = new Map<string, { at: number; value: unknown }>();

function cacheGet<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  // refresh recency
  cache.delete(key);
  cache.set(key, hit);
  return hit.value as T;
}

function cacheSet(key: string, value: unknown) {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

/* ───────────────────────── provider health (circuit breaker) ───────────────────────── */

const coolingUntil = new Map<ProviderId, number>();
const isCooling = (p: ProviderId) => (coolingUntil.get(p) ?? 0) > Date.now();
const cool = (p: ProviderId, seconds: number) => coolingUntil.set(p, Date.now() + Math.min(Math.max(seconds, 5), 120) * 1000);

/* ───────────────────────── Nominatim usage policy: max 1 request / second ───────────────────────── */

let nominatimTail: Promise<unknown> = Promise.resolve();
let nominatimLast = 0;

function nominatimSlot<T>(task: () => Promise<T>): Promise<T> {
  const run = nominatimTail.then(async () => {
    const wait = nominatimLast + 1_100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    nominatimLast = Date.now();
    return task();
  });
  nominatimTail = run.catch(() => undefined);
  return run;
}

/* ───────────────────────── fetch helper ───────────────────────── */

async function getJson(url: URL, extraHeaders: Record<string, string> = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...extraHeaders },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    throw new ProviderError(error instanceof Error ? error.message : "network error");
  }
  if (!res.ok) {
    const retry = Number.parseInt(res.headers.get("retry-after") ?? "", 10);
    throw new ProviderError(`HTTP ${res.status}`, res.status, Number.isFinite(retry) ? retry : undefined);
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError("invalid JSON");
  }
}

/* ───────────────────────── query types ───────────────────────── */

export interface GeocodeQuery {
  q: string;
  mode: GeocodeMode;
  limit: number;
  lang: string;
  lat?: number;
  lon?: number;
}

export interface ReverseQuery {
  lat: number;
  lon: number;
  lang: string;
  /** Map-zoom style hint (3 = country, 10 = city, 16 = building). */
  zoom: number;
}

/* ───────────────────────── provider calls ───────────────────────── */

async function photonSearch(q: GeocodeQuery): Promise<Place[]> {
  const url = new URL(`${endpoints.photon}/api/`);
  url.searchParams.set("q", q.q);
  url.searchParams.set("limit", String(Math.min(q.limit + 3, 15))); // some results are filtered out
  url.searchParams.set("lang", PHOTON_LANGS.has(q.lang) ? q.lang : "en");
  if (q.lat !== undefined && q.lon !== undefined) {
    url.searchParams.set("lat", q.lat.toFixed(4));
    url.searchParams.set("lon", q.lon.toFixed(4));
  }
  return parsePhoton(await getJson(url)).slice(0, q.limit);
}

function nominatimSearch(q: GeocodeQuery): Promise<Place[]> {
  return nominatimSlot(async () => {
    const url = new URL(`${endpoints.nominatim}/search`);
    url.searchParams.set("q", q.q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", String(q.limit));
    url.searchParams.set("accept-language", q.lang);
    if (env.GEOCODER_CONTACT_EMAIL) url.searchParams.set("email", env.GEOCODER_CONTACT_EMAIL);
    return parseNominatim(await getJson(url));
  });
}

async function openMeteoSearch(q: GeocodeQuery): Promise<Place[]> {
  const url = new URL(`${endpoints["open-meteo"]}/v1/search`);
  url.searchParams.set("name", q.q);
  url.searchParams.set("count", String(q.limit));
  url.searchParams.set("language", q.lang);
  url.searchParams.set("format", "json");
  return parseOpenMeteo(await getJson(url));
}

async function photonReverse(r: ReverseQuery): Promise<Place | null> {
  const url = new URL(`${endpoints.photon}/reverse`);
  url.searchParams.set("lat", r.lat.toFixed(6));
  url.searchParams.set("lon", r.lon.toFixed(6));
  url.searchParams.set("lang", PHOTON_LANGS.has(r.lang) ? r.lang : "en");
  url.searchParams.set("limit", "1");
  return parsePhoton(await getJson(url))[0] ?? null;
}

function nominatimReverse(r: ReverseQuery): Promise<Place | null> {
  return nominatimSlot(async () => {
    const url = new URL(`${endpoints.nominatim}/reverse`);
    url.searchParams.set("lat", r.lat.toFixed(6));
    url.searchParams.set("lon", r.lon.toFixed(6));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("zoom", String(r.zoom));
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", r.lang);
    if (env.GEOCODER_CONTACT_EMAIL) url.searchParams.set("email", env.GEOCODER_CONTACT_EMAIL);
    const json = (await getJson(url)) as { error?: unknown };
    if (json && typeof json === "object" && "error" in json) return null; // open ocean / no data
    return parseNominatimOne(json);
  });
}

/* ───────────────────────── orchestration ───────────────────────── */

function failureRetry(errors: ProviderError[]): number | undefined {
  const waits = errors.map((e) => e.retryAfter).filter((n): n is number => typeof n === "number");
  return waits.length ? Math.min(...waits) : undefined;
}

/**
 * Provider order:
 *  - suggest (type-ahead): Photon, then Open-Meteo. Nominatim's public policy forbids
 *    autocomplete, so it is never used for per-keystroke queries.
 *  - search (explicit Enter): Nominatim, then Photon, then Open-Meteo.
 */
function orderFor(mode: GeocodeMode): ProviderId[] {
  const preferred: ProviderId[] = mode === "suggest" ? ["photon", "open-meteo"] : ["nominatim", "photon", "open-meteo"];
  return preferred.filter((p) => ENABLED.includes(p));
}

export async function geocode(query: GeocodeQuery): Promise<GeocodeResponse> {
  const key = `g|${query.mode}|${query.lang}|${query.limit}|${query.q.toLowerCase()}|${query.lat?.toFixed(1) ?? ""},${query.lon?.toFixed(1) ?? ""}`;
  const cached = cacheGet<GeocodeResponse>(key);
  if (cached) return cached;

  const calls: Record<ProviderId, (q: GeocodeQuery) => Promise<Place[]>> = {
    photon: photonSearch,
    nominatim: nominatimSearch,
    "open-meteo": openMeteoSearch,
  };

  const order = orderFor(query.mode);
  const errors: ProviderError[] = [];
  let tried = 0;

  for (const provider of order) {
    if (isCooling(provider)) continue;
    try {
      const places = await calls[provider](query);
      // An empty answer from the first provider is a valid answer; only fall through on errors.
      const result: GeocodeResponse = { places, provider, fallback: provider !== order[0] };
      cacheSet(key, result);
      return result;
    } catch (error) {
      tried += 1;
      const e = error instanceof ProviderError ? error : new ProviderError("unexpected error");
      errors.push(e);
      if (e.status === 429 || (e.status !== undefined && e.status >= 500) || e.status === undefined) {
        cool(provider, e.retryAfter ?? 20);
      }
      console.warn(`[zarth] geocoder "${provider}" failed (${e.message}); trying next provider`);
    }
  }
  throw new AllProvidersFailed(failureRetry(errors));
}

export async function reverseGeocode(query: ReverseQuery): Promise<ReverseResponse> {
  const key = `r|${query.lang}|${query.zoom}|${query.lat.toFixed(4)},${query.lon.toFixed(4)}`;
  const cached = cacheGet<ReverseResponse>(key);
  if (cached) return cached;

  // Coarse zoom levels (country / region) are answered best by Nominatim's area lookup.
  const order: ProviderId[] = (query.zoom >= 12 ? ["photon", "nominatim"] : ["nominatim", "photon"]).filter(
    (p): p is ProviderId => ENABLED.includes(p as ProviderId),
  ) as ProviderId[];

  const errors: ProviderError[] = [];
  let tried = 0;
  let answered = false;
  let place: Place | null = null;
  let provider: ReverseResponse["provider"] = null;

  for (const p of order) {
    if (isCooling(p)) continue;
    try {
      const found = p === "photon" ? await photonReverse(query) : await nominatimReverse(query);
      tried += 1;
      answered = true;
      if (found) {
        place = found;
        provider = p;
        break;
      }
    } catch (error) {
      tried += 1;
      const e = error instanceof ProviderError ? error : new ProviderError("unexpected error");
      errors.push(e);
      if (e.status === 429 || (e.status !== undefined && e.status >= 500) || e.status === undefined) cool(p, e.retryAfter ?? 20);
      console.warn(`[zarth] reverse geocoder "${p}" failed (${e.message})`);
    }
  }

  if (!answered) throw new AllProvidersFailed(failureRetry(errors));
  const result: ReverseResponse = { place, provider, fallback: provider !== null && provider !== order[0] };
  cacheSet(key, result);
  return result;
}

/* ───────────────────────── per-client rate limiting ───────────────────────── */

const buckets = new Map<string, number[]>();

/** Best-effort client identity for rate limiting (first X-Forwarded-For hop, else a shared bucket). */
export function clientKey(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
}

/**
 * Sliding-window limiter, best effort: state lives in this server instance's memory,
 * so on serverless hosts each instance counts separately. Use an edge/WAF limit for hard guarantees.
 */
export function rateLimit(key: string, limit: number, windowMs: number): { ok: true } | { ok: false; retryAfter: number } {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return { ok: false, retryAfter: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5_000) {
    for (const [k, v] of buckets) if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
  }
  return { ok: true };
}
