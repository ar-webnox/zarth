// Generates every ZARTH brand asset (symbol, logos, favicons, PWA icons, Open Graph
// image) from one source of truth. Output is committed to /public, so you only need
// `npm run assets` if you change the brand.
//
// The symbol: a planet disc with a Z cut out of it and a gold orbital arc ending in
// a satellite. The wordmark is vector outlines (scripts/zarth-wordmark.mjs), so the
// logo files render identically everywhere with no font dependency. Only the
// Open Graph tagline uses a live font ("Instrument Sans" if installed).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { WORDMARK } from "./zarth-wordmark.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = (...p) => path.join(root, "public", ...p);
mkdirSync(pub("icons"), { recursive: true });
mkdirSync(pub("brand"), { recursive: true });

const THEMES = {
  // For dark backgrounds
  dark: { disc: "#e7eef7", gold: "#d6b25e", word: "#e7eef7", ring: "#07111f" },
  // For light backgrounds
  light: { disc: "#07111f", gold: "#a9812b", word: "#07111f", ring: "#ffffff" },
};
const TILE = "#07111f";

const CX = 256;
const CY = 256;
const polar = (r, deg) => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)];
const f1 = (n) => n.toFixed(1);

/** The ZARTH symbol on a 512 x 512 canvas (transparent). `simple` is the small-size variant. */
function symbolBody(theme, { simple = false, tileColor = null } = {}) {
  const t = THEMES[theme];
  const r = simple ? 206 : 188;
  const disc = `M ${CX - r} ${CY} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  // The Z, cut out of the disc with the even-odd rule.
  const z = "M140 160 H372 V208 L222 304 H372 V352 H140 V304 L290 208 H140 Z";
  let out = `<path fill="${t.disc}" fill-rule="evenodd" d="${disc} ${z}"/>`;

  if (simple) {
    const ring = tileColor ?? t.ring;
    out += `<circle cx="414" cy="98" r="40" fill="${t.gold}" stroke="${ring}" stroke-width="12"/>`;
  } else {
    const arcR = 224;
    const [x1, y1] = polar(arcR, -112);
    const [x2, y2] = polar(arcR, -30);
    out += `<path d="M ${f1(x1)} ${f1(y1)} A ${arcR} ${arcR} 0 0 1 ${f1(x2)} ${f1(y2)}" fill="none" stroke="${t.gold}" stroke-width="12" stroke-linecap="round"/>`;
    out += `<circle cx="${f1(x2)}" cy="${f1(y2)}" r="21" fill="${t.gold}"/>`;
  }
  return out;
}

const svg = (w, h, inner, viewBox = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${inner}</svg>`;

const symbolSVG = (theme) => svg(512, 512, symbolBody(theme));

/** Horizontal lockup: symbol + ZARTH wordmark. Returns { inner, width, height } in lockup units. */
function lockup(theme) {
  const size = 160;
  const symbolScale = size / 512;
  const capTarget = 62;
  const ws = capTarget / WORDMARK.capHeight;
  const gap = 34;
  const wordX = size + gap;
  const baseline = size / 2 + capTarget / 2;
  const width = Math.ceil(wordX + WORDMARK.width * ws);
  const inner = `<g transform="scale(${symbolScale})">${symbolBody(theme)}</g>
  <path fill="${THEMES[theme].word}" transform="translate(${wordX} ${f1(baseline)}) scale(${ws.toFixed(5)})" d="${WORDMARK.d}"/>`;
  return { inner, width, height: size };
}

/** ZARTH wordmark alone (no symbol), as outlines. */
const WORDMARK_CAP = 62;
const wordmarkSize = () => ({
  width: Math.ceil((WORDMARK.width * WORDMARK_CAP) / WORDMARK.capHeight),
  height: WORDMARK_CAP,
});
const wordmarkSVG = (theme) => {
  const { width, height } = wordmarkSize();
  const ws = WORDMARK_CAP / WORDMARK.capHeight;
  return svg(
    width,
    height,
    `<path fill="${THEMES[theme].word}" transform="translate(0 ${height}) scale(${ws.toFixed(5)})" d="${WORDMARK.d}"/>`,
  );
};

const logoSVG = (theme) => {
  const l = lockup(theme);
  return svg(l.width, l.height, l.inner);
};

/** App icon tile. `rounded` for browsers, square for Apple and maskable icons. */
function iconSVG({ rounded = true, scale = 0.76, simple = false } = {}) {
  const offset = (512 - 512 * scale) / 2;
  const bg = rounded
    ? `<rect width="512" height="512" rx="116" fill="${TILE}"/><rect x="2" y="2" width="508" height="508" rx="114" fill="none" stroke="#2fd3c3" stroke-opacity="0.25" stroke-width="4"/>`
    : `<rect width="512" height="512" fill="${TILE}"/>`;
  return svg(
    512,
    512,
    `${bg}<g transform="translate(${offset} ${offset}) scale(${scale})">${symbolBody("dark", { simple, tileColor: TILE })}</g>`,
  );
}

/** Open Graph image, 1200 x 630. */
function ogSVG() {
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const stars = Array.from({ length: 150 }, () => {
    const x = rand() * 1200;
    const y = rand() * 630;
    const s = rand() < 0.08 ? 1.7 : rand() * 1.0 + 0.4;
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${s.toFixed(2)}" fill="#cfe4ff" opacity="${(0.2 + rand() * 0.55).toFixed(2)}"/>`;
  }).join("");

  const capTarget = 92;
  const ws = capTarget / WORDMARK.capHeight;
  const font = "Instrument Sans, Helvetica, Arial, sans-serif";
  const base = 296 + capTarget / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="sky" cx="80%" cy="50%" r="80%">
      <stop offset="0" stop-color="#10305a"/>
      <stop offset="0.5" stop-color="#081628"/>
      <stop offset="1" stop-color="#03070d"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0.5" stop-color="#2fd3c3" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#2fd3c3" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#sky)"/>
  ${stars}
  <circle cx="896" cy="315" r="400" fill="url(#halo)"/>
  <g transform="translate(640 59) scale(1)">${symbolBody("dark")}</g>
  <path fill="#e7eef7" transform="translate(80 ${base}) scale(${ws.toFixed(5)})" d="${WORDMARK.d}"/>
  <rect x="84" y="${base - capTarget - 58}" width="72" height="4" rx="2" fill="#d6b25e"/>
  <text x="84" y="${base + 66}" font-family="${font}" font-size="38" fill="#d6b25e" letter-spacing="1">Earth Explorer</text>
  <text x="84" y="${base + 130}" font-family="${font}" font-size="29" fill="#8fa3ba">Fly across a real 3D satellite globe,</text>
  <text x="84" y="${base + 168}" font-family="${font}" font-size="29" fill="#8fa3ba">right in your browser.</text>
</svg>`;
}

async function png(source, width, file) {
  await sharp(Buffer.from(source), { density: Math.min(2400, Math.max(72, Math.ceil((width / 512) * 72 * 4))) })
    .resize(width, width)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log("  wrote", path.relative(root, file));
}

/** Transparent PNG of an SVG at the given pixel width, keeping its aspect ratio. */
async function pngByWidth(source, svgWidth, svgHeight, width, file) {
  const height = Math.round((width * svgHeight) / svgWidth);
  await sharp(Buffer.from(source), { density: Math.min(2400, Math.ceil((width / svgWidth) * 72)) })
    .resize(width, height)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log("  wrote", path.relative(root, file));
}

/** Builds a PNG-embedded .ico file. */
async function ico(source, sizes, file) {
  const images = [];
  for (const s of sizes) {
    images.push({
      size: s,
      data: await sharp(Buffer.from(source), { density: 288 }).resize(s, s).png({ compressionLevel: 9 }).toBuffer(),
    });
  }
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  writeFileSync(file, Buffer.concat([header, ...entries, ...images.map((i) => i.data)]));
  console.log("  wrote", path.relative(root, file));
}

console.log("Generating ZARTH brand assets…");
console.log("  lockup size:", lockup("dark").width, "x", lockup("dark").height, "| wordmark size:", wordmarkSize().width, "x", wordmarkSize().height);

// Vector brand files
const dims = lockup("dark");
for (const theme of ["dark", "light"]) {
  writeFileSync(pub("brand", `zarth-symbol-${theme}.svg`), symbolSVG(theme));
  writeFileSync(pub("brand", `zarth-logo-${theme}.svg`), logoSVG(theme));
  writeFileSync(pub("brand", `zarth-wordmark-${theme}.svg`), wordmarkSVG(theme));
}
writeFileSync(pub("brand", "zarth-app-icon.svg"), iconSVG({ rounded: true }));
writeFileSync(pub("favicon.svg"), iconSVG({ rounded: true, scale: 0.9, simple: true }));
console.log("  wrote public/brand/*.svg and public/favicon.svg");

// High-resolution transparent PNGs
for (const theme of ["dark", "light"]) {
  await png(symbolSVG(theme), 1024, pub("brand", `zarth-symbol-${theme}.png`));
  await pngByWidth(logoSVG(theme), dims.width, dims.height, 3000, pub("brand", `zarth-logo-${theme}.png`));
}

// Favicons
const small = iconSVG({ rounded: true, scale: 0.92, simple: true });
await png(small, 16, pub("favicon-16x16.png"));
await png(small, 32, pub("favicon-32x32.png"));
await ico(small, [16, 32, 48], pub("favicon.ico"));

// PWA + Apple icons
await png(iconSVG({ rounded: true }), 192, pub("icons", "icon-192.png"));
await png(iconSVG({ rounded: true }), 512, pub("icons", "icon-512.png"));
await png(iconSVG({ rounded: false, scale: 0.6 }), 512, pub("icons", "icon-maskable-512.png"));
await png(iconSVG({ rounded: false, scale: 0.76 }), 180, pub("apple-touch-icon.png"));

// Open Graph image
await sharp(Buffer.from(ogSVG()), { density: 144 }).resize(1200, 630).png({ compressionLevel: 9 }).toFile(pub("og-image.png"));
console.log("  wrote public/og-image.png");

console.log("Done.");
