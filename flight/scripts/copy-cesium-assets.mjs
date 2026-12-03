import { cpSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Copies the Cesium runtime assets (Workers, ThirdParty, Assets, Widgets) into public/cesium so
// CESIUM_BASE_URL="/cesium" works in dev and in the production build. The folder is gitignored.
const require = createRequire(import.meta.url);
const pkgJson = require.resolve("cesium/package.json");
const source = path.join(path.dirname(pkgJson), "Build", "Cesium");
const target = path.join(process.cwd(), "public", "cesium");

if (!existsSync(source)) {
  console.error(`Cesium build folder not found: ${source}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
for (const dir of ["Workers", "ThirdParty", "Assets", "Widgets"]) {
  cpSync(path.join(source, dir), path.join(target, dir), { recursive: true });
}
console.log("Copied Cesium assets to public/cesium");
