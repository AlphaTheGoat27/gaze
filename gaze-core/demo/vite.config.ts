import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Dev-only live test page for @gaze/core. Not part of the package build (tsconfig.build.json only compiles src/).
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  resolve: {
    // The package's own public entry, served from source so edits show up live.
    alias: [{ find: /^@gaze\/core$/, replacement: fileURLToPath(new URL("../src/index.ts", import.meta.url)) }],
  },
  server: { port: 5173, strictPort: false, host: "localhost" },
});