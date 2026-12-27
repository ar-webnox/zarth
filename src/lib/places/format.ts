import type { Extent, Place, PlaceKind } from "@/lib/geocoding/types";

export const KIND_LABEL: Record<PlaceKind, string> = {
  country: "Country",
  region: "Region",
  city: "City",
  town: "Town",
  village: "Village",
  district: "District",
  landmark: "Landmark",
  natural: "Natural feature",
  water: "Water",
  mountain: "Mountain",
  river: "River",
  lake: "Lake",
  island: "Island",
  continent: "Continent",
  address: "Street",
  pin: "Dropped pin",
  place: "Place",
};

/** 12.3456 -> `12°20′44″ N` */
function toDms(value: number, positive: string, negative: string): string {
  const abs = Math.abs(value);
  let deg = Math.floor(abs);
  let min = Math.floor((abs - deg) * 60);
  let sec = Math.round(((abs - deg) * 60 - min) * 60);
  if (sec === 60) {
    sec = 0;
    min += 1;
  }
  if (min === 60) {
    min = 0;
    deg += 1;
  }
  return `${deg}°${String(min).padStart(2, "0")}′${String(sec).padStart(2, "0")}″ ${value >= 0 ? positive : negative}`;
}

export const formatDecimalCoords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? "E" : "W"}`;

export const formatDmsCoords = (lat: number, lon: number) => `${toDms(lat, "N", "S")}, ${toDms(lon, "E", "W")}`;

/** Plain `lat, lon` for clipboards and map apps. */
export const formatCopyCoords = (lat: number, lon: number) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

const EARTH_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Approximate width x height of an extent in km (null if it is a point). */
export function extentSizeKm(extent: Extent | undefined): { width: number; height: number } | null {
  if (!extent) return null;
  const [w, s, e, n] = extent;
  const lonSpan = e >= w ? e - w : e + 360 - w;
  const height = rad(n - s) * EARTH_KM;
  const midLat = (n + s) / 2;
  const width = rad(lonSpan) * EARTH_KM * Math.cos(rad(midLat));
  if (height < 0.05 && width < 0.05) return null;
  return { width: Math.abs(width), height: Math.abs(height) };
}

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function formatKm(km: number): string {
  if (km < 1) return `${nf.format(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${nf.format(km)} km`;
}

export const formatPopulation = (n: number) => nf.format(n);

/** Name of the zoom level the camera is currently at. */
export function zoomLevelName(altitudeMetres: number): string {
  if (altitudeMetres > 9_000_000) return "Planet";
  if (altitudeMetres > 3_000_000) return "Continent";
  if (altitudeMetres > 700_000) return "Country";
  if (altitudeMetres > 150_000) return "Region";
  if (altitudeMetres > 25_000) return "City";
  if (altitudeMetres > 4_000) return "District";
  return "Street";
}

export function openStreetMapUrl(place: Place): string {
  if (place.osm) return `https://www.openstreetmap.org/${place.osm.type}/${place.osm.id}`;
  return `https://www.openstreetmap.org/?mlat=${place.latitude.toFixed(5)}&mlon=${place.longitude.toFixed(5)}#map=12/${place.latitude.toFixed(5)}/${place.longitude.toFixed(5)}`;
}

/** Map-zoom style hint used for reverse geocoding, from camera altitude. */
export function reverseZoomForAltitude(altitude: number): number {
  if (altitude > 3_000_000) return 3;
  if (altitude > 700_000) return 5;
  if (altitude > 150_000) return 8;
  if (altitude > 25_000) return 10;
  if (altitude > 4_000) return 14;
  return 17;
}
