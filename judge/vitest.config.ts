import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: [
      { find: /^@gaze\/core\/test-utils$/, replacement: root("../gaze-core/src/test-utils/index.ts") },
      { find: /^@gaze\/core$/, replacement: root("../gaze-core/src/index.ts") },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reportsDirectory: "./coverage",
      reporter: ["text-summary", "text"],
      include: ["game/**/*.ts", "hooks/useJudgeGame.ts"],
      thresholds: { lines: 70 },
    },
  },
});
