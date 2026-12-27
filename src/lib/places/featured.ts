import type { Place, PlaceKind } from "@/lib/geocoding/types";

/**
 * Hand-picked places. They power the "Explore" shortcuts and double as an
 * offline/fallback source when the search service cannot be reached.
 * `altitude` is the camera height (metres) that frames each place well.
 */
type Seed = [name: string, subtitle: string, kind: PlaceKind, lat: number, lon: number, altitude: number, code?: string];

const COUNTRIES: Seed[] = [
  ["United States", "", "country", 39.8, -98.6, 7_500_000, "US"],
  ["Canada", "", "country", 56.1, -106.3, 8_500_000, "CA"],
  ["Mexico", "", "country", 23.6, -102.5, 4_200_000, "MX"],
  ["Brazil", "", "country", -14.2, -51.9, 7_000_000, "BR"],
  ["United Kingdom", "", "country", 54.0, -2.5, 1_800_000, "GB"],
  ["France", "", "country", 46.6, 2.5, 2_200_000, "FR"],
  ["Germany", "", "country", 51.2, 10.4, 1_800_000, "DE"],
  ["Italy", "", "country", 42.8, 12.6, 2_000_000, "IT"],
  ["Spain", "", "country", 40.2, -3.6, 2_200_000, "ES"],
  ["Egypt", "", "country", 26.8, 30.8, 2_600_000, "EG"],
  ["South Africa", "", "country", -29.0, 24.7, 3_000_000, "ZA"],
  ["Pakistan", "", "country", 30.4, 69.3, 3_200_000, "PK"],
  ["India", "", "country", 22.9, 79.6, 5_000_000, "IN"],
  ["China", "", "country", 35.9, 104.2, 7_500_000, "CN"],
  ["Japan", "", "country", 36.2, 138.3, 3_200_000, "JP"],
  ["Indonesia", "", "country", -2.5, 118.0, 6_000_000, "ID"],
  ["Australia", "", "country", -25.7, 134.5, 7_000_000, "AU"],
  ["Russia", "", "country", 61.5, 99.5, 11_000_000, "RU"],
];

const CITIES: Seed[] = [
  ["Tokyo", "Japan", "city", 35.6762, 139.6503, 60_000, "JP"],
  ["Paris", "Île-de-France, France", "city", 48.8566, 2.3522, 35_000, "FR"],
  ["New York", "New York, United States", "city", 40.7128, -74.006, 50_000, "US"],
  ["London", "England, United Kingdom", "city", 51.5072, -0.1276, 50_000, "GB"],
  ["Dubai", "United Arab Emirates", "city", 25.2048, 55.2708, 60_000, "AE"],
  ["Singapore", "", "city", 1.3521, 103.8198, 45_000, "SG"],
  ["Sydney", "New South Wales, Australia", "city", -33.8688, 151.2093, 50_000, "AU"],
  ["Cairo", "Egypt", "city", 30.0444, 31.2357, 50_000, "EG"],
  ["Istanbul", "Türkiye", "city", 41.0082, 28.9784, 55_000, "TR"],
  ["Rio de Janeiro", "Brazil", "city", -22.9068, -43.1729, 55_000, "BR"],
  ["Karachi", "Sindh, Pakistan", "city", 24.8607, 67.0011, 60_000, "PK"],
  ["Cape Town", "Western Cape, South Africa", "city", -33.9249, 18.4241, 55_000, "ZA"],
];

const LANDMARKS: Seed[] = [
  ["Mount Everest", "Nepal and China", "natural", 27.9881, 86.925, 28_000],
  ["Grand Canyon", "Arizona, United States", "natural", 36.1069, -112.1129, 45_000, "US"],
  ["Great Pyramid of Giza", "Giza, Egypt", "landmark", 29.9792, 31.1342, 3_000, "EG"],
  ["Machu Picchu", "Cusco, Peru", "landmark", -13.1631, -72.545, 6_000, "PE"],
  ["Eiffel Tower", "Paris, France", "landmark", 48.8584, 2.2945, 2_500, "FR"],
  ["Taj Mahal", "Agra, India", "landmark", 27.1751, 78.0421, 3_000, "IN"],
  ["Statue of Liberty", "New York, United States", "landmark", 40.6892, -74.0445, 2_500, "US"],
  ["Mount Fuji", "Japan", "natural", 35.3606, 138.7274, 30_000, "JP"],
  ["Niagara Falls", "Ontario, Canada", "natural", 43.0962, -79.0377, 8_000, "CA"],
  ["Great Barrier Reef", "Queensland, Australia", "water", -18.2871, 147.6992, 600_000, "AU"],
];

const toPlace = (group: string) => ([name, subtitle, kind, latitude, longitude, altitude, code]: Seed): Place => ({
  id: `featured:${group}:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  name,
  subtitle,
  kind,
  latitude,
  longitude,
  altitude,
  countryCode: code,
  source: "featured",
});

export const FEATURED = {
  countries: COUNTRIES.map(toPlace("country")),
  cities: CITIES.map(toPlace("city")),
  landmarks: LANDMARKS.map(toPlace("landmark")),
} as const;

const ALL: Place[] = [...FEATURED.countries, ...FEATURED.cities, ...FEATURED.landmarks];

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Case- and accent-insensitive prefix/substring matches over the featured list. */
export function matchFeatured(query: string, limit = 5): Place[] {
  const q = fold(query.trim());
  if (!q) return [];
  const starts: Place[] = [];
  const contains: Place[] = [];
  for (const place of ALL) {
    const name = fold(place.name);
    if (name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q))) starts.push(place);
    else if (name.includes(q)) contains.push(place);
  }
  return [...starts, ...contains].slice(0, limit);
}
