const km = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const km1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export function formatAltitude(metres: number): string {
  if (!Number.isFinite(metres) || metres <= 0) return "–";
  if (metres < 1000) return `${Math.round(metres)} m`;
  if (metres < 100_000) return `${km1.format(metres / 1000)} km`;
  return `${km.format(metres / 1000)} km`;
}

export function formatLatitude(value: number | null): string {
  if (value === null) return "–";
  return `${Math.abs(value).toFixed(2)}° ${value >= 0 ? "N" : "S"}`;
}

export function formatLongitude(value: number | null): string {
  if (value === null) return "–";
  return `${Math.abs(value).toFixed(2)}° ${value >= 0 ? "E" : "W"}`;
}

const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

export function formatHeading(degrees: number): string {
  const normalised = ((degrees % 360) + 360) % 360;
  const cardinal = CARDINALS[Math.round(normalised / 45) % 8];
  return `${Math.round(normalised) % 360}° ${cardinal}`;
}
