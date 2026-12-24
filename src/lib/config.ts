/**
 * Central configuration. Everything brand- or environment-specific lives here
 * so Stage 2+ features (and a future rename) only touch one file.
 * NEXT_PUBLIC_* variables must be referenced statically so Next.js can inline them.
 */

export const siteConfig = {
  name: "ZARTH",
  tagline: "Earth Explorer",
  title: "ZARTH – Earth Explorer",
  description:
    "Fly across a real 3D satellite globe in your browser. ZARTH is a premium Earth explorer built on CesiumJS: smooth, fast and installable.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  themeColor: "#050b16",
  keywords: [
    "ZARTH",
    "3D Earth",
    "interactive globe",
    "satellite imagery",
    "CesiumJS",
    "Earth explorer",
    "world map",
    "geography",
  ],
} as const;

export type ImageryMode = "esri" | "ion" | "custom" | "offline";

const parseMode = (value: string | undefined): ImageryMode => {
  const v = (value ?? "").trim().toLowerCase();
  return v === "ion" || v === "custom" || v === "offline" || v === "esri" ? v : "esri";
};

const parseInt10 = (value: string | undefined, fallback: number) => {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
};

export const globeConfig = {
  imageryMode: parseMode(process.env.NEXT_PUBLIC_IMAGERY_PROVIDER),
  ionToken: (process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN ?? "").trim(),
  worldTerrain: process.env.NEXT_PUBLIC_ENABLE_WORLD_TERRAIN === "true",
  customUrlTemplate: (process.env.NEXT_PUBLIC_IMAGERY_URL_TEMPLATE ?? "").trim(),
  customMaxLevel: parseInt10(process.env.NEXT_PUBLIC_IMAGERY_MAX_LEVEL, 18),
  customCredit: (process.env.NEXT_PUBLIC_IMAGERY_CREDIT ?? "").trim(),
  /** Where the prebuilt CesiumJS runtime is served from (see scripts/copy-cesium.mjs). */
  cesiumBaseUrl: "/cesium/",
  /** Default home view centre (degrees). */
  home: { longitude: 25, latitude: 22 },
  /** Camera limits (metres). */
  minZoomDistance: 250,
  maxZoomDistance: 55_000_000,
} as const;
