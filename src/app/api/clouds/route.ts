import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A near-real-time global cloud image (equirectangular PNG with transparency),
 * refreshed every few hours by a community service from EUMETSAT data. Proxied so
 * it is cached once per server and the source can be swapped with CLOUDS_URL.
 */
const SOURCE = process.env.CLOUDS_URL || "https://clouds.matteason.co.uk/images/2048x1024/clouds-alpha.png";
const TTL = 60 * 60_000;
let cached: { at: number; body: ArrayBuffer } | null = null;

export async function GET() {
  if (!cached || Date.now() - cached.at > TTL) {
    try {
      const res = await fetch(SOURCE, { signal: AbortSignal.timeout(12_000), cache: "no-store" });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) throw new Error(`HTTP ${res.status} ${type}`);
      cached = { at: Date.now(), body: await res.arrayBuffer() };
    } catch (error) {
      console.warn("[zarth] cloud imagery unavailable", error instanceof Error ? error.message : error);
      // Serve the previous image if we have one.
      if (!cached) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
  }
  return new NextResponse(cached.body, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=1800" } });
}
