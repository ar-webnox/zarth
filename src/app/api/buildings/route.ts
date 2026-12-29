import { NextResponse, type NextRequest } from "next/server";
import { clientKey, rateLimit } from "@/lib/geocoding/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Real building footprints from OpenStreetMap via the Overpass API. Heights come
 * only from mapped tags (`height`, `building:levels`); unknown heights are reported
 * as unknown so the client never invents them. Overpass is a shared free service,
 * so requests are small, cached and rate limited.
 */
const ENDPOINT = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
const USER_AGENT = `ZARTH-EarthExplorer/0.4 (${process.env.NEXT_PUBLIC_SITE_URL || "https://localhost"}${
  process.env.GEOCODER_CONTACT_EMAIL ? `; ${process.env.GEOCODER_CONTACT_EMAIL}` : ""
})`;
const MAX_SPAN = 0.03; // degrees, about 3 km
const MAX_ELEMENTS = 2500;
const TTL = 30 * 60_000;

interface Building {
  /** [lon, lat, lon, lat, …] */
  ring: number[];
  /** Metres or null when OpenStreetMap records no height. */
  height: number | null;
  base: number;
}

const cache = new Map<string, { at: number; buildings: Building[] }>();

const metres = (v: unknown): number | null => {
  if (typeof v !== "string") return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(m|metres|meters)?\s*$/i.exec(v);
  const n = match ? Number(match[1]) : Number.NaN;
  return n > 0 && n < 1000 ? n : null;
};

function parse(json: unknown): Building[] {
  const elements = (json as { elements?: unknown[] })?.elements;
  if (!Array.isArray(elements)) return [];
  const out: Building[] = [];
  for (const raw of elements) {
    const el = raw as { geometry?: { lat: number; lon: number }[]; tags?: Record<string, string> };
    if (!el.geometry || el.geometry.length < 4) continue;
    const ring = el.geometry.flatMap((p) => [Number(p.lon.toFixed(6)), Number(p.lat.toFixed(6))]);
    if (!ring.every(Number.isFinite)) continue;
    const levels = Number(el.tags?.["building:levels"]);
    const height = metres(el.tags?.height) ?? (levels > 0 && levels < 250 ? levels * 3.2 : null);
    const base = metres(el.tags?.min_height) ?? 0;
    out.push({ ring, height, base: height !== null && base < height ? base : 0 });
  }
  return out;
}

export async function GET(request: NextRequest) {
  const [w, s, e, n] = (request.nextUrl.searchParams.get("bbox") ?? "").split(",").map(Number);
  const valid = [w, s, e, n].every(Number.isFinite) && e > w && n > s && Math.abs(s) <= 85 && Math.abs(n) <= 85 && Math.abs(w) <= 180 && Math.abs(e) <= 180;
  if (!valid || e - w > MAX_SPAN || n - s > MAX_SPAN) {
    return NextResponse.json({ error: "bad_request", message: "bbox must be w,s,e,n and at most 0.03° wide." }, { status: 400 });
  }
  const limiter = rateLimit(`buildings:${clientKey(request.headers)}`, 15, 60_000);
  if (!limiter.ok) {
    return NextResponse.json({ error: "rate_limited", retryAfter: limiter.retryAfter }, { status: 429, headers: { "Retry-After": String(limiter.retryAfter) } });
  }

  const bbox = [s, w, n, e].map((v) => v.toFixed(3)).join(",");
  const hit = cache.get(bbox);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ buildings: hit.buildings, truncated: hit.buildings.length >= MAX_ELEMENTS });

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: `[out:json][timeout:20];way["building"](${bbox});out tags geom ${MAX_ELEMENTS};` }),
      signal: AbortSignal.timeout(22_000),
      cache: "no-store",
    });
    if (res.status === 429 || res.status === 504) {
      return NextResponse.json({ error: "rate_limited", retryAfter: 30 }, { status: 429, headers: { "Retry-After": "30" } });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buildings = parse(await res.json());
    cache.set(bbox, { at: Date.now(), buildings });
    if (cache.size > 60) cache.delete(cache.keys().next().value as string);
    return NextResponse.json({ buildings, truncated: buildings.length >= MAX_ELEMENTS }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (error) {
    console.warn("[zarth] Overpass unavailable", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
