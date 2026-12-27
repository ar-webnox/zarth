import type { ApiErrorBody, GeocodeMode, GeocodeResponse, ReverseResponse } from "./types";

export type GeocodeErrorKind = "rate_limited" | "offline" | "unavailable" | "bad_request" | "aborted";

export class GeocodeError extends Error {
  constructor(
    readonly kind: GeocodeErrorKind,
    message: string,
    /** Seconds to wait before retrying, when the server said so. */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new GeocodeError("offline", "You appear to be offline.");
  }

  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new GeocodeError("aborted", "Request cancelled.");
    throw new GeocodeError(navigator.onLine === false ? "offline" : "unavailable", "Could not reach the search service.");
  }

  if (res.ok) return (await res.json()) as T;

  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await res.json()) as Partial<ApiErrorBody>;
  } catch {
    /* non-JSON error body */
  }
  const headerRetry = Number.parseInt(res.headers.get("retry-after") ?? "", 10);
  const retryAfter = body.retryAfter ?? (Number.isFinite(headerRetry) ? headerRetry : undefined);

  if (res.status === 429) throw new GeocodeError("rate_limited", body.message ?? "Too many searches. Please wait a moment.", retryAfter);
  if (res.status === 400) throw new GeocodeError("bad_request", body.message ?? "That search isn't valid.");
  throw new GeocodeError("unavailable", body.message ?? "Search is temporarily unavailable.", retryAfter);
}

export interface SearchOptions {
  mode?: GeocodeMode;
  limit?: number;
  lat?: number;
  lon?: number;
  signal?: AbortSignal;
}

const userLang = () => (typeof navigator !== "undefined" ? navigator.language.slice(0, 2).toLowerCase() : "en");

export function searchPlaces(query: string, options: SearchOptions = {}): Promise<GeocodeResponse> {
  return request<GeocodeResponse>(
    "/api/geocode",
    { q: query, mode: options.mode ?? "suggest", limit: options.limit ?? 7, lat: options.lat, lon: options.lon, lang: userLang() },
    options.signal,
  );
}

export function reversePlace(lat: number, lon: number, zoom: number, signal?: AbortSignal): Promise<ReverseResponse> {
  return request<ReverseResponse>("/api/reverse", { lat, lon, zoom, lang: userLang() }, signal);
}
