import { NextResponse, type NextRequest } from "next/server";
import { AllProvidersFailed, clientKey, rateLimit, reverseGeocode } from "@/lib/geocoding/server";
import type { ApiErrorBody } from "@/lib/geocoding/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, body: ApiErrorBody, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  const zoom = Math.min(Math.max(Math.trunc(Number(params.get("zoom")) || 10), 3), 18);
  const lang = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(params.get("lang") ?? "") ? (params.get("lang") as string).slice(0, 2) : "en";

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return fail(400, { error: "bad_request", message: "Valid lat and lon are required." });
  }

  const limiter = rateLimit(`reverse:${clientKey(request.headers)}`, 20, 60_000);
  if (!limiter.ok) {
    return fail(
      429,
      { error: "rate_limited", message: "Too many lookups. Please wait a moment.", retryAfter: limiter.retryAfter },
      { "Retry-After": String(limiter.retryAfter) },
    );
  }

  try {
    const result = await reverseGeocode({ lat, lon, lang, zoom });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (error) {
    if (error instanceof AllProvidersFailed) {
      return fail(503, { error: "unavailable", message: "Location lookup is temporarily unavailable.", retryAfter: error.retryAfter });
    }
    console.error("[zarth] /api/reverse failed", error);
    return fail(503, { error: "unavailable", message: "Location lookup is temporarily unavailable." });
  }
}
