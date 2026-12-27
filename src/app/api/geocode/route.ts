import { NextResponse, type NextRequest } from "next/server";
import { AllProvidersFailed, clientKey, geocode, rateLimit } from "@/lib/geocoding/server";
import type { ApiErrorBody, GeocodeMode } from "@/lib/geocoding/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, body: ApiErrorBody, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers });

const num = (v: string | null) => {
  if (v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ");
  const mode: GeocodeMode = params.get("mode") === "search" ? "search" : "suggest";
  const limit = Math.min(Math.max(Math.trunc(num(params.get("limit")) ?? 7), 1), 10);
  const lang = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(params.get("lang") ?? "") ? (params.get("lang") as string).slice(0, 2) : "en";
  const lat = num(params.get("lat"));
  const lon = num(params.get("lon"));
  const bias = lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

  if (q.length < 2 || q.length > 120) {
    return fail(400, { error: "bad_request", message: "Search text must be between 2 and 120 characters." });
  }

  const limiter = rateLimit(`geocode:${clientKey(request.headers)}`, 45, 60_000);
  if (!limiter.ok) {
    return fail(
      429,
      { error: "rate_limited", message: "Too many searches. Please wait a moment.", retryAfter: limiter.retryAfter },
      { "Retry-After": String(limiter.retryAfter) },
    );
  }

  try {
    const result = await geocode({ q, mode, limit, lang, lat: bias ? lat : undefined, lon: bias ? lon : undefined });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, max-age=120" } });
  } catch (error) {
    if (error instanceof AllProvidersFailed) {
      const retryAfter = error.retryAfter;
      return fail(
        503,
        { error: "unavailable", message: "Search services are temporarily unavailable.", retryAfter },
        retryAfter ? { "Retry-After": String(retryAfter) } : undefined,
      );
    }
    console.error("[zarth] /api/geocode failed", error);
    return fail(503, { error: "unavailable", message: "Search is temporarily unavailable." });
  }
}
