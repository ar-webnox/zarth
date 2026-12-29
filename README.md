# ZARTH – Earth Explorer

A premium, installable 3D Earth explorer built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS** and **CesiumJS**.

This repository is **Stage 1: the foundation**. It ships a polished, working globe, a complete interface shell, real brand assets and a PWA base. Stage 2 adds place search and navigation (see below). Layers and data features are intentionally left for later stages.

## What's in Stage 1

- Real interactive CesiumJS globe: drag to rotate, scroll or pinch to zoom, touch gestures, smooth camera flights
- Satellite imagery with **no API key required**, plus an automatic offline fallback
- Space background, optional atmosphere (off by default) and day/night lighting
- Premium glass interface: top navigation, place search, globe controls, status panel, settings
- Working controls: zoom in/out, reset view, reset to north (compass), fullscreen, settings
- Loading screen driven by real load progress
- Live status panel: altitude, latitude, longitude, heading, imagery source, data attribution
- Responsive layout for phone, tablet and desktop, with a mobile menu
- Installable PWA with service worker, manifest, maskable icon
- ZARTH brand: symbol, wordmark and lockup logos (dark and light, SVG and transparent PNG), favicons (`.ico`, SVG, 16/32 PNG), 192 and 512 icons, maskable icon, Apple touch icon, Open Graph image
- SEO: metadata, Open Graph, Twitter card, `robots.txt`, `sitemap.xml`, JSON-LD

## Requirements

- Node.js **18.18 or newer** (20 or 22 recommended)
- npm 9 or newer
- A browser with WebGL (every current desktop and mobile browser)

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

`npm install` automatically copies the CesiumJS runtime into `public/cesium` (this folder is generated and git-ignored). `npm run dev` and `npm run build` re-check it, so you never need to do this by hand.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build |
| `npm start` | Serve the production build (run `npm run build` first) |
| `npm run typecheck` | TypeScript check without emitting files |
| `npm run assets` | Regenerate all brand assets in `public/` (optional) |

The service worker is registered **only in production builds**, so test installability with `npm run build && npm start`.

## Environment variables

Everything is optional. Copy `.env.example` to `.env.local` to customise.

| Variable | Default | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Public URL, used for Open Graph, canonical link, sitemap and robots. Set it to your real domain in production. |
| `NEXT_PUBLIC_IMAGERY_PROVIDER` | `esri` | Base imagery: `esri`, `ion`, `custom` or `offline`. |
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | empty | Optional [Cesium ion](https://ion.cesium.com) token. Enables `ion` imagery and world terrain. |
| `NEXT_PUBLIC_ENABLE_WORLD_TERRAIN` | `false` | `true` turns on Cesium World Terrain (needs the ion token). |
| `NEXT_PUBLIC_IMAGERY_URL_TEMPLATE` | empty | XYZ tile URL for `custom`, e.g. `https://tiles.example.com/{z}/{x}/{y}.jpg`. |
| `NEXT_PUBLIC_IMAGERY_MAX_LEVEL` | `18` | Highest zoom level of your custom tiles. |
| `NEXT_PUBLIC_IMAGERY_CREDIT` | empty | Attribution text for your custom tiles. |

`NEXT_PUBLIC_*` values are embedded in the browser bundle, so use an ion token restricted to your own domains.

### Imagery sources

| Mode | Notes |
| --- | --- |
| `esri` (default) | Esri World Imagery. No key needed. Esri asks for attribution (shown automatically). Review Esri's terms before commercial use. |
| `ion` | Cesium World Imagery. Requires `NEXT_PUBLIC_CESIUM_ION_TOKEN`. |
| `custom` | Any XYZ tile service, for example a provider you have a key with. |
| `offline` | Natural Earth II, bundled with CesiumJS. Low resolution, works with no network. |

If the selected source cannot be reached (at startup or if tile requests keep failing), the app falls back to `offline` automatically and the status panel says so.

## Project structure

```
zarth/
├─ public/
│  ├─ brand/              ZARTH symbol, wordmark and logo (dark + light, SVG + PNG), app icon
│  ├─ screenshots/        install-dialog screenshots referenced by the manifest
│  ├─ icons/              icon-192, icon-512, icon-maskable-512
│  ├─ favicon.ico / .svg / -16x16 / -32x32, apple-touch-icon.png, og-image.png
│  ├─ sw.js               service worker
│  └─ cesium/             generated on install (git-ignored)
├─ scripts/
│  ├─ copy-cesium.mjs     copies the Cesium runtime into public/cesium
│  └─ generate-assets.mjs generates every brand asset
└─ src/
   ├─ app/                layout, page, manifest, robots, sitemap, styles
   ├─ components/
   │  ├─ brand/           Logo (lockup and wordmark), LogoMark (symbol)
   │  ├─ globe/           EarthExplorer, GlobeCanvas, GlobeControls, StatusBar,
   │  │                   SettingsPanel, LoadingScreen
   │  ├─ layout/          TopNav, SearchBar
   │  ├─ search/          SearchResults, SearchSheet (phones), PlaceIcon
   │  ├─ pwa/             ServiceWorkerRegister
   │  └─ ui/              IconButton, Switch, Segmented
   ├─ hooks/              useSettings, useFullscreen, useInstallPrompt, useGlobeSnapshot
   └─ lib/
      ├─ cesium/          controller, loader, imagery, types
      ├─ config.ts        brand + environment configuration
      ├─ format.ts        number and coordinate formatting
      └─ cn.ts
```

## Stage 2: search and navigation

- **Global place search** for countries, cities, towns, landmarks and natural features, with autocomplete, keyboard navigation and highlighted matches.
- **Fly to a result.** The camera frames the place's extent (a whole country or just a landmark) and a marker is dropped. Flight time scales with distance.
- **Location panel** with name, type, region and country, decimal and DMS coordinates (copyable), elevation/population/time zone when the provider has them, area size and a link to OpenStreetMap.
- **Click or tap the globe** to drop a pin; the spot is identified by reverse geocoding.
- **Search history**: the last 8 places you flew to, stored only in your browser (`localStorage`), removable one by one or all at once.
- **Explore shortcuts**: countries, cities and landmarks you can fly to without typing. They also work offline.
- **Navigation**: live camera coordinates, altitude, zoom level name (Planet, Continent, Country, Region, City, District, Street), compass (reset north), tilt toggle and rotation.
- **Mobile**: a full-screen search sheet with large touch targets and 16 px input text (no iOS zoom).

Keyboard shortcuts (when not typing): `/` or `Ctrl/Cmd+K` search, `+` `-` zoom, `H` home view, `N` north, `T` tilt, `[` `]` rotate.

### How search works

Browsers never call the geocoders directly. They call `/api/geocode` and `/api/reverse`, small server routes that add caching, rate limiting, an identifying User-Agent and provider fallback. No API key is needed and any key you add later stays on the server.

| Request | Provider order | Why |
| --- | --- | --- |
| Type-ahead suggestions | Photon, then Open-Meteo | Photon is built for autocomplete. Nominatim's public policy forbids it, so it is never used per keystroke. |
| Enter / explicit search | Nominatim, then Photon, then Open-Meteo | Nominatim is allowed for single explicit searches (throttled to 1 per second). |
| Click on globe (reverse) | Photon or Nominatim by zoom level | Coarse zoom asks for a country/region, fine zoom for a place. |

Resilience:

- A provider that errors or returns 429 is paused for a short cooldown and the next one answers.
- Each visitor is limited to 45 searches and 20 lookups per minute (best effort per server instance), with `Retry-After` and a visible countdown that retries once automatically.
- Results are cached for 10 minutes on the server and per session in the browser; requests are debounced and stale ones cancelled.
- If every service is down or you are offline, the search box falls back to the built-in popular places and says so.

Attribution is shown in the results footer and the location panel: © OpenStreetMap contributors (ODbL) for Photon and Nominatim and Open-Meteo / GeoNames (CC BY 4.0).

Server-only variables (see `.env.example`): `GEOCODER_CONTACT_EMAIL`, `GEOCODER_PROVIDERS`, `PHOTON_URL`, `NOMINATIM_URL`, `OPEN_METEO_GEOCODING_URL`. None of them are exposed to the browser.

## Stage 3: geographic intelligence

- **Country borders and names** drawn on the globe, with hover highlighting (mouse) and selection by click or tap.
- **Country cards** with flag, official name, continent, population, area, density, capital, languages, currency, calling code, domain, neighbours and a Wikipedia summary, plus tabs for cities, nature and landmarks.
- **Continent cards** with totals and member countries.
- **Layers** (the stacked-squares button): borders, country names, capitals, major cities, landmarks, mountains, rivers, lakes, islands, geographical regions, oceans and seas. Choices are remembered.
- **Clicking the globe:** a marker opens that feature. Otherwise, from 300 km altitude and higher you get the country (or ocean/sea); closer than that you get a pin identified by reverse geocoding.
- Markers are thinned by zoom level, hidden on the far side of the globe and de-overlapped.

### Geographic data

| Data | Source | Licence |
| --- | --- | --- |
| Borders, population estimates, cities, rivers, lakes, seas, landforms, peaks | [Natural Earth](https://www.naturalearthdata.com/) | Public domain |
| Capitals, area, languages, currencies, neighbours | [mledoze/countries](https://github.com/mledoze/countries) | ODbL 1.0 |
| Short descriptions (loaded on demand) | Wikipedia REST API | CC BY-SA 4.0 |
| Landmarks (`public/data/geo/landmarks.json`) | Curated by hand | Part of this project |

The files in `public/data/geo` are compact derivatives (about 1 MB in total), fetched only when needed and cached by the browser and service worker. Rebuild them with `npm run geodata` (downloads the sources into `.geodata-cache/`). Because a derivative of an ODbL database is shipped, keep the attribution and share changes to that data under the same licence.

Boundaries are generalised, shown as Natural Earth draws them and imply no position on disputed territories. Population figures are estimates from the source's stated year.

Optional server variable: `WIKIPEDIA_URL` (defaults to `https://en.wikipedia.org`).

## Stage 4: realistic 3D Earth

Open **Earth view** (map button in the globe controls).

| Feature | Source | If it is unreachable |
| --- | --- | --- |
| Satellite | Esri World Imagery (or `NEXT_PUBLIC_IMAGERY_PROVIDER`) | Bundled Natural Earth II |
| Street map | OpenStreetMap tiles | Bundled Natural Earth II |
| Terrain map | Esri World Terrain Base | Bundled Natural Earth II |
| Topographic | OpenTopoMap (CC-BY-SA) | Bundled Natural Earth II |
| Dark map | CARTO Dark Matter | Darkened Natural Earth II |
| 3D terrain | AWS "Terrain Tiles" elevation (Cesium World Terrain with an ion token) | Smooth globe, with a notice |
| 3D buildings | OpenStreetMap footprints through Overpass (Cesium OSM Buildings with an ion token) | Notice and retry |
| Night lights | NASA GIBS city lights (2012 composite) | Night side without lights |
| Clouds | Community global cloud image from EUMETSAT data | Notice and retry |

- **Terrain:** height exaggeration 1–3×, elevation colours or contour lines, ground elevation in the status bar and relief shortcuts (Everest, Grand Canyon, Matterhorn, Fuji). Tilt the view to see depth.
- **Buildings:** load below 4 km for the area around the screen centre (about 1.6 km square). Heights come only from OpenStreetMap `height` or `building:levels`; buildings without either are drawn as flat slabs.
- **Sky and light:** day/night with a time-of-day slider, atmospheric glow (off by default), stars, sun and moon.
- **Grid:** latitude/longitude lines that refine as you zoom, with coordinates under the pointer.
- All choices are remembered in the browser.

**Before launching commercially:** the public OpenStreetMap, OpenTopoMap, CARTO, Esri, Overpass and cloud services each have usage policies and no uptime guarantee. Point the variables in `.env.example` at providers you have an agreement with.

## How the globe is wired

- **Cesium stays out of the webpack bundle.** The prebuilt runtime is loaded on demand from `/cesium/Cesium.js` only when the globe mounts. This avoids every SSR and bundler conflict, keeps first-load JavaScript small (about 117 kB) and means nothing heavy is parsed before it is needed.
- **One controller owns the viewer.** `GlobeController` creates the Cesium viewer exactly once, applies settings imperatively and tears everything down in `destroy()` (listeners, observers, animation frames, the viewer itself). React Strict Mode's double mount is handled with a cancellation flag, so the engine never initialises twice.
- **Request-render mode.** The globe only renders when something changes, so an idle page uses almost no CPU or GPU.
- **Minimal re-renders.** Live camera data flows through `useSyncExternalStore`; only the status bar and compass re-render while the camera moves.
- **Responsive framing.** The home view is computed from the viewport's aspect ratio so the whole globe fits on phones and wide screens alike.

## PWA

- `app/manifest.ts` serves `/manifest.webmanifest` with `any` and `maskable` icons.
- `public/sw.js` is deliberately conservative: pages are network-first with an offline fallback, build assets and the Cesium runtime are cached and map tiles always go to the network.
- An **Install ZARTH** button appears (top bar or settings) in browsers that support the install prompt. On iOS use Share, then Add to Home Screen.
- The manifest sets the name and short name to `ZARTH`, includes `any` and `maskable` icons, a theme and background colour of `#050b16`, `standalone` display, scope `/`, one app shortcut (Explore the globe) and install-dialog screenshots.
- Renaming from the earlier working title: the service worker cache and the saved-settings key were renamed and old settings are read once so nothing is lost. Browsers that installed the old app should reinstall it to pick up the new name and icon.
- Installability requires HTTPS (or `localhost`).

## Brand

**Symbol.** A planet disc with a Z cut out of it and a gold orbital arc that ends in a satellite. It works in one colour, on dark or light backgrounds and down to 16 px (the favicon drops the arc and enlarges the satellite).

**Wordmark.** ZARTH in Sora Bold with generous tracking, converted to vector outlines so the logo files never depend on a font.

**Colours.** Midnight `#07111f`, mist `#e7eef7`, teal `#2fd3c3` (interface accent), gold `#d6b25e` (on light backgrounds `#a9812b`).

**Typography.** Sora (headings and brand moments) and Instrument Sans (interface text). Both are variable fonts, self-hosted through Fontsource, so there are no third-party font requests and only the Latin subset used is downloaded.

| File | Use |
| --- | --- |
| `public/brand/zarth-logo-dark.svg` / `.png` | Symbol + wordmark for dark backgrounds |
| `public/brand/zarth-logo-light.svg` / `.png` | Symbol + wordmark for light backgrounds |
| `public/brand/zarth-symbol-dark.svg` / `.png` | Symbol alone, dark backgrounds |
| `public/brand/zarth-symbol-light.svg` / `.png` | Symbol alone, light backgrounds |
| `public/brand/zarth-wordmark-dark.svg` / `-light.svg` | Lettering alone |
| `public/brand/zarth-app-icon.svg` | App icon tile |

The PNGs are transparent: logos are 3000 px wide and symbols 1024 px square.

All assets come from `scripts/generate-assets.mjs` (`npm run assets`). The wordmark outlines are in `scripts/zarth-wordmark.mjs`. The product name and tagline live in `src/lib/config.ts`.

## Troubleshooting

- **Blank globe or "could not start 3D graphics"**: enable hardware acceleration in your browser or update the browser or graphics drivers.
- **`/cesium/Cesium.js` returns 404**: run `node scripts/copy-cesium.mjs --strict` (it also runs automatically on `dev` and `build`).
- **Imagery looks low resolution**: the Esri source could not be reached and the offline fallback is active. Check your network or choose another source.

## Known limitations (Stage 1)

- Place search relies on free public services (see below). They are rate limited and offered without a service-level guarantee; use your own Photon/Nominatim instance for heavy production traffic.
- The fullscreen control is hidden on browsers without the Fullscreen API (notably iPhone Safari).
- Day/night lighting uses the sun position at the moment it is switched on; it does not animate in real time.
- Default imagery depends on Esri's public service. For commercial production, use `ion` or `custom` with a provider you have an agreement with.
- Offline use after the first visit serves the app shell and the low-resolution fallback imagery only.

## Licence notes

CesiumJS is Apache 2.0 licensed. Its logo and data attribution are shown in the status panel and must stay visible. Fonts (Sora, Instrument Sans) are SIL OFL 1.1 and are self-hosted through Fontsource.
