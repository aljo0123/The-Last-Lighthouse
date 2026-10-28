import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    ...devices["Desktop Chrome"]
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], browserName: "chromium" }
    }
  ],
  webServer: [
    {
      command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: false,
      timeout: 30_000
    },
    {
      // The production bundle is built and served from a nested path so the
      // deployed build is verified the way a portal actually hosts it.
      command: "npm run build && node scripts/serve-dist.mjs 4174 game",
      url: "http://127.0.0.1:4174/game/",
      reuseExistingServer: false,
      timeout: 120_000
    }
  ]
});
