import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.e2e.ts",
  use: { baseURL: "http://localhost:3001" },
  webServer: { command: "pnpm --filter @gaze/flight dev", url: "http://localhost:3001", reuseExistingServer: true, timeout: 120_000, env: { NEXT_PUBLIC_E2E: "1" } },
});
