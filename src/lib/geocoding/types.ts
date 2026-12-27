/** Shared place model used by the geocoding API, the search UI, the info panel and the globe. */

export type PlaceKind =
  | "country"
  | "region"
  | "city"
  | "town"
  | "village"
  | "district"
  | "landmark"
  | "natural"
  | "water"
  | "mountain"
  | "river"
  | "lake"
  | "island"
  | "continent"
  | "address"
  | "pin"
  | "place";

/** [west, south, east, north] in degrees. `west > east` means the box crosses the antimeridian. */
export type Extent = [number, number, number, number];

export type GeocoderSource = "photon" | "nominatim" | "open-meteo" | "featured" | "globe";

export interface Place {
  id: string;
  name: string;
  /** Human-readable hierarchy, e.g. "Paris, Île-de-France, France". */
  subtitle: string;
  kind: PlaceKind;
  latitude: number;
  longitude: number;
  extent?: Extent;
  /** Preferred camera altitude in metres (used instead of the extent when set). */
  altitude?: number;
  countryCode?: string;
  country?: string;
  region?: string;
  /** Metres above sea level, when the provider reports it. */
  elevation?: number;
  population?: number;
  timezone?: string;
  osm?: { type: "node" | "way" | "relation"; id: number };
  source: GeocoderSource;
}

export type GeocodeMode = "suggest" | "search";

export interface GeocodeResponse {
  places: Place[];
  provider: Exclude<GeocoderSource, "featured" | "globe">;
  /** True when the preferred provider failed and another one answered. */
  fallback: boolean;
}

export interface ReverseResponse {
  place: Place | null;
  provider: Exclude<GeocoderSource, "featured" | "globe"> | null;
  fallback: boolean;
}

export interface ApiErrorBody {
  error: "bad_request" | "rate_limited" | "unavailable";
  message: string;
  retryAfter?: number;
}

export const PROVIDER_ATTRIBUTION: Record<GeocodeResponse["provider"], { label: string; href: string }> = {
  photon: { label: "Photon · © OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
  nominatim: { label: "Nominatim · © OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
  "open-meteo": { label: "Open-Meteo Geocoding · GeoNames (CC BY 4.0)", href: "https://open-meteo.com/en/docs/geocoding-api" },
};
