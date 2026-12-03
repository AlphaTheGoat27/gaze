import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.e2e.ts",
  use: { baseURL: "http://localhost:3000", viewport: { width: 1280, height: 800 } },
  webServer: { command: "pnpm --filter @gaze/judge dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000, env: { NEXT_PUBLIC_E2E: "1" } },
});
