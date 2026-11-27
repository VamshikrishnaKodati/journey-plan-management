import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  expect: { timeout: 7000 },
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], channel: "chrome" },
    },
    { name: "tablet-webkit", use: { ...devices["iPad Mini"] } },
  ],
  webServer: {
    command: "node server/index.js",
    url: "http://127.0.0.1:4173/api/health",
    reuseExistingServer: false,
    env: {
      PORT: "4173",
      DATABASE_URL: "",
      PGLITE_PATH: "data/e2e-pglite",
      DEMO_PASSWORD: "JourneyDemo!2026",
      LOGIN_RATE_LIMIT: "200",
      E2E: "1",
      E2E_SECRET: "e2e",
    },
    timeout: 30000,
  },
});
