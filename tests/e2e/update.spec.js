import { createServer, request as httpRequest } from "node:http";
import { expect } from "@playwright/test";
import { test, mutationHeaders } from "./fixtures.js";

test("a browser stuck on the legacy offline screen upgrades without losing pending visits or login", async ({
  page,
}) => {
  test.setTimeout(60000);
  let legacy = true;
  const legacyHtml =
    "<!doctype html><html><body><h1>Plan the next visit</h1><p>Legacy single-page administration</p></body></html>";
  const legacyWorker = `self.addEventListener('install',event=>event.waitUntil(caches.open('workbox-precache-legacy').then(cache=>cache.put('/legacy-shell',new Response(${JSON.stringify(legacyHtml)},{headers:{'Content-Type':'text/html'}})))));self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));self.addEventListener('fetch',event=>{if(event.request.mode==='navigate'&&!new URL(event.request.url).pathname.startsWith('/api/'))event.respondWith(caches.open('workbox-precache-legacy').then(cache=>cache.match('/legacy-shell')));});`;
  const server = createServer((incoming, outgoing) => {
    if (legacy && !incoming.url.startsWith("/api/")) {
      outgoing.setHeader("Cache-Control", "no-store");
      outgoing.setHeader(
        "Content-Type",
        incoming.url === "/sw.js" ? "application/javascript" : "text/html",
      );
      outgoing.end(incoming.url === "/sw.js" ? legacyWorker : legacyHtml);
      return;
    }
    const upstream = httpRequest(
      {
        hostname: "127.0.0.1",
        port: 4173,
        path: incoming.url,
        method: incoming.method,
        headers: incoming.headers,
      },
      (response) => {
        outgoing.writeHead(response.statusCode, response.headers);
        response.pipe(outgoing);
      },
    );
    upstream.on("error", () => {
      outgoing.writeHead(502);
      outgoing.end("Upstream unavailable");
    });
    incoming.pipe(upstream);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await page.goto(origin);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Plan the next visit" }),
    ).toBeVisible();
    await page.evaluate(async () => {
      localStorage.setItem("upgrade-preservation-marker", "keep");
      await new Promise((resolve, reject) => {
        const open = indexedDB.open("journey-plan", 10);
        open.onupgradeneeded = () => {
          const snapshots = open.result.createObjectStore("snapshots", {
            keyPath: "userId",
          });
          const pending = open.result.createObjectStore("pending", {
            keyPath: "operationId",
          });
          pending.createIndex("userId", "userId");
          pending.createIndex("createdAt", "createdAt");
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("pending", "readwrite");
          tx.objectStore("pending").put({
            operationId: "upgrade-proof",
            userId: 2,
            stopId: 999,
            createdAt: Date.now(),
            action: {
              operationId: "upgrade-proof",
              version: 0,
              status: "pending",
              notes: "Keep my offline visit",
            },
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });
    legacy = false;
    const login = await page.request.post(`${origin}/api/login`, {
      headers: mutationHeaders,
      data: { username: "admin_test", password: "JourneyDemo!2026" },
    });
    expect(login.ok()).toBeTruthy();
    await page.reload();
    // A normal reload still shows the old cached page although the server has the new build.
    await expect(
      page.getByRole("heading", { name: "Plan the next visit" }),
    ).toBeVisible();
    // Keep another legacy client open while recovering, as in a user's normal
    // browser profile with multiple application tabs.
    const oldTab = await page.context().newPage();
    await oldTab.goto(origin);
    await page.goto(`${origin}/api/application-update`);
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Administration modules" }),
    ).toBeVisible();
    await expect(page.locator(".admin-footer")).toContainText("v2.0.0");
    await expect(page).toHaveURL(/\/api\/application-shell\?app-update=/);
    await page.reload();
    await expect(page.locator(".admin-footer")).toContainText("v2.0.0");
    await oldTab.close();
    const preserved = await page.evaluate(async () => {
      const note = await new Promise((resolve, reject) => {
        const open = indexedDB.open("journey-plan");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db
            .transaction("pending")
            .objectStore("pending")
            .get("upgrade-proof");
          read.onsuccess = () => {
            db.close();
            resolve(read.result?.action.notes);
          };
          read.onerror = () => reject(read.error);
        };
      });
      return {
        marker: localStorage.getItem("upgrade-preservation-marker"),
        note,
      };
    });
    expect(preserved).toEqual({
      marker: "keep",
      note: "Keep my offline visit",
    });
    await page.screenshot({
      path: `test-results/updated-dashboard-${test.info().project.name}.png`,
      fullPage: true,
    });
  } finally {
    await page.goto("about:blank");
    await new Promise((resolve) => server.close(resolve));
  }
});
