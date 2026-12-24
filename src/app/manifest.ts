import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    lang: "en",
    dir: "ltr",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: siteConfig.themeColor,
    theme_color: siteConfig.themeColor,
    categories: ["navigation", "travel", "education"],
    shortcuts: [
      {
        name: "Explore the globe",
        short_name: "Explore",
        description: "Open ZARTH on the home view of the globe",
        url: "/?source=shortcut",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
    screenshots: [
      {
        src: "/screenshots/zarth-wide.png",
        sizes: "1280x720",
        type: "image/png",
        form_factor: "wide",
        label: "ZARTH showing a 3D satellite globe with navigation and status panels",
      },
      {
        src: "/screenshots/zarth-narrow.png",
        sizes: "540x960",
        type: "image/png",
        form_factor: "narrow",
        label: "ZARTH on a phone with compact controls",
      },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
