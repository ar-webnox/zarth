import { NextResponse, type NextRequest } from "next/server";
import { clientKey, rateLimit } from "@/lib/geocoding/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Short Wikipedia summaries (CC BY-SA) for countries and features, proxied so we can
 * cache them, identify ourselves as Wikimedia asks and fail quietly.
 */
const BASE = (process.env.WIKIPEDIA_URL || "https://en.wikipedia.org").replace(/\/$/, "");
const USER_AGENT = `ZARTH-EarthExplorer/0.3 (${process.env.NEXT_PUBLIC_SITE_URL || "https://localhost"}${
  process.env.GEOCODER_CONTACT_EMAIL ? `; ${process.env.GEOCODER_CONTACT_EMAIL}` : ""
})`;
const TTL = 24 * 60 * 60_000;
const cache = new Map<string, { at: number; summary: Summary | null }>();

interface Summary {
  title: string;
  extract: string;
  url: string;
  image?: { src: string; width: number; height: number };
}

async function fetchSummary(title: string): Promise<Summary | null> {
  const hit = cache.get(title);
  if (hit && Date.now() - hit.at < TTL) return hit.summary;

  const res = await fetch(`${BASE}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(6_000),
    cache: "no-store",
  });
  if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);

  let summary: Summary | null = null;
  if (res.ok) {
    const json = (await res.json()) as {
      type?: string;
      title?: string;
      extract?: string;
      thumbnail?: { source?: string; width?: number; height?: number };
      content_urls?: { desktop?: { page?: string } };
    };
    const url = json.content_urls?.desktop?.page;
    if (json.type === "standard" && json.extract && url?.startsWith("https://")) {
      const t = json.thumbnail;
      summary = {
        title: json.title ?? title,
        extract: json.extract.length > 600 ? `${json.extract.slice(0, 597).replace(/\s+\S*$/, "")}…` : json.extract,
        url,
        image: t?.source?.startsWith("https://upload.wikimedia.org/") ? { src: t.source, width: t.width ?? 320, height: t.height ?? 200 } : undefined,
      };
    }
  }
  cache.set(title, { at: Date.now(), summary });
  if (cache.size > 400) cache.delete(cache.keys().next().value as string);
  return summary;
}

const valid = (s: string | null): s is string => !!s && s.trim().length >= 2 && s.length <= 120 && !/[#<>[\]{}|]/.test(s);

export async function GET(request: NextRequest) {
  const titles = [request.nextUrl.searchParams.get("title"), request.nextUrl.searchParams.get("alt")].filter(valid);
  if (!titles.length) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const limiter = rateLimit(`wiki:${clientKey(request.headers)}`, 40, 60_000);
  if (!limiter.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(limiter.retryAfter) } });
  }

  try {
    for (const title of titles) {
      const summary = await fetchSummary(title.trim());
      if (summary) return NextResponse.json({ summary }, { headers: { "Cache-Control": "public, max-age=86400" } });
    }
    return NextResponse.json({ summary: null }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (error) {
    console.warn("[zarth] Wikipedia summary unavailable", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
