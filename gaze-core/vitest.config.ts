import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (p: string): string => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests import the package the way apps do: through its public entry points.
    alias: [
      { find: /^@gaze\/core\/test-utils$/, replacement: src("test-utils/index.ts") },
      { find: /^@gaze\/core$/, replacement: src("index.ts") },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reportsDirectory: "./coverage",
      reporter: ["text-summary", "text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/index.ts", "src/types.ts", "src/**/*.d.ts", "src/estimator/webgazer-loader.ts"],
      thresholds: { lines: 80 },
    },
  },
});
