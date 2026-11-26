import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync, writeFileSync } from "node:fs";

const version = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
).version;
const buildId = new Date().toISOString();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BUILD__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    {
      name: "application-release",
      writeBundle() {
        writeFileSync(
          "dist/version.json",
          JSON.stringify({ version, buildId, features: "admin-modules-v2" }),
        );
      },
    },
    VitePWA({
      registerType: "prompt",
      manifest: {
        name: "Journey Plan",
        short_name: "Journey Plan",
        start_url: "/",
        display: "standalone",
        background_color: "#f7f8f8",
        theme_color: "#185d46",
        icons: [
          {
            src: "/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ["**/*.{js,css,html,svg,ico}"],
        globIgnores: ["**/AdminWorkspace*", "**/VisitMap*", "**/papaparse*"],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin &&
              url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: {
              cacheName: "journey-lazy-assets",
              expiration: { maxEntries: 40, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  server: { proxy: { "/api": "http://127.0.0.1:3001" } },
});
