// Copies the prebuilt CesiumJS runtime (workers, assets, widgets CSS, Cesium.js)
// from node_modules into public/cesium so it can be loaded on demand in the browser.
// Runs automatically on `npm install`, `npm run dev` and `npm run build`.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const strict = process.argv.includes("--strict");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = path.join(root, "node_modules", "cesium");
const srcDir = path.join(pkgDir, "Build", "Cesium");
const destDir = path.join(root, "public", "cesium");
const stampFile = path.join(destDir, ".version");

function fail(message) {
  console.warn(`[cesium] ${message}`);
  process.exit(strict ? 1 : 0);
}

if (!existsSync(srcDir)) {
  fail("CesiumJS is not installed yet (node_modules/cesium/Build/Cesium not found). Run `npm install`.");
}

const version = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8")).version;
const current = existsSync(stampFile) ? readFileSync(stampFile, "utf8").trim() : "";

if (current === version && existsSync(path.join(destDir, "Cesium.js"))) {
  process.exit(0);
}

rmSync(destDir, { recursive: true, force: true });
mkdirSync(destDir, { recursive: true });

for (const entry of ["Cesium.js", "Workers", "ThirdParty", "Assets", "Widgets"]) {
  const from = path.join(srcDir, entry);
  if (!existsSync(from)) continue;
  cpSync(from, path.join(destDir, entry), {
    recursive: true,
    filter: (file) => !file.endsWith(".map"),
  });
}

writeFileSync(stampFile, version);
console.log(`[cesium] Copied CesiumJS ${version} to public/cesium`);
