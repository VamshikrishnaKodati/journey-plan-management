import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config.js";

// Separate evidence keeps the original cross-engine report available.
export default defineConfig({
  ...base,
  webServer:
    process.env.E2E_MANAGED_SERVER === "1" ? undefined : base.webServer,
  outputDir: "test-results/chromium-review",
  use: {
    ...base.use,
    baseURL: process.env.E2E_BASE_URL || base.use.baseURL,
    launchOptions: process.env.CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  reporter: [
    ["list"],
    [
      "html",
      { open: "never", outputFolder: "playwright-report/chromium-review" },
    ],
    ["json", { outputFile: "test-results/chromium-review/results.json" }],
  ],
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], browserName: "chromium" },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], browserName: "chromium" },
    },
    {
      name: "tablet-chromium",
      use: { ...devices["iPad Mini"], browserName: "chromium" },
    },
  ],
});
