import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

// Dev-only live test page for @gaze/core. Not part of the package build (tsconfig.build.json only compiles src/).
export default defineConfig({
  root: here("."),
  resolve: {
    alias: [
      // The package's own public entry, served from source so edits show up live.
      { find: /^@gaze\/core$/, replacement: here("../src/index.ts") },
      // webgazer's "module" entry (src/index.mjs) uses extensionless relative imports that esbuild cannot
      // resolve. Use the prebuilt, self-contained CommonJS bundle instead (module.exports = webgazer).
      { find: /^webgazer$/, replacement: "webgazer/dist/webgazer.commonjs2.js" },
    ],
  },
  optimizeDeps: {
    // Pre-bundle the CommonJS build to ESM. import("webgazer") then yields { default: webgazer },
    // which src/estimator/webgazer-loader.ts unwraps with `mod.default ?? mod`.
    include: ["webgazer/dist/webgazer.commonjs2.js"],
  },
  server: { port: 5173, strictPort: false, host: "localhost" },
});