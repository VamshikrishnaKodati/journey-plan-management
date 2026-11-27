import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createApp } from "../server/app.js";

// Public documentation media always uses disposable, synthetic data.
process.env.DEMO_PASSWORD = "JourneyDemo!2026";
const app = await createApp({ databaseUrl: "", dbPath: ":memory:" });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
});
const folder = "docs/media";
mkdirSync(folder, { recursive: true });
let adminContext;
let salesContext;
try {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  await app.db
    .prepare(
      "UPDATE customers SET latitude=23.52+id*0.001,longitude=87.31+id*0.001",
    )
    .run();
  adminContext = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    recordVideo: {
      dir: ".review-assets/demo-videos",
      size: { width: 1440, height: 960 },
    },
  });
  const page = await adminContext.newPage();
  const login = await adminContext.request.post(`${origin}/api/login`, {
    headers: { "X-Journey-Request": "1" },
    data: { username: "admin_test", password: process.env.DEMO_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  const { date } = await login.json();
  const seeded = await adminContext.request.post(`${origin}/api/admin/routes`, {
    headers: { "X-Journey-Request": "1" },
    data: {
      name: "Durgapur morning route",
      code: "DGP-AM-01",
      company_id: 1,
      warehouse_id: 2,
      vehicle_id: 3,
      role_id: 5,
      user_id: 2,
      valid_from: date,
      valid_to: date,
      frequency: "daily",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      start_time: "09:00",
      active: true,
      version: 0,
      customers: [1, 2, 3, 4, 5].map((id) => ({
        customer_id: id,
        duration: 30,
        priority: id === 1 ? "high" : "normal",
      })),
    },
  });
  expect(seeded.status()).toBe(201);
  // Generate the assigned daily snapshot before the administrator tour.
  const bootstrap = await browser.newContext();
  await bootstrap.request.post(`${origin}/api/login`, {
    headers: { "X-Journey-Request": "1" },
    data: { username: "vansales_test01", password: process.env.DEMO_PASSWORD },
  });
  await bootstrap.request.get(`${origin}/api/today`);
  await bootstrap.close();
  await adminContext.clearCookies();
  await page.goto(origin);
  await page.getByLabel("Username", { exact: true }).fill("admin_test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Administration modules" });
  const hold = () => page.waitForTimeout(1400); // Deliberate reading time in the walkthrough.
  for (const [label, file, heading] of [
    ["Dashboard", "dashboard", "Dashboard"],
    ["Customers", "customers", "Customers"],
    ["Routes", "routes", "Routes"],
    ["Daily Plans", "daily-plans", "Plan the next visit"],
    ["Track Progress", "tracking", "Track Progress"],
    ["Users", "users", "Users"],
    ["Master data", "master-data", "Master data"],
  ]) {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    if (label === "Dashboard")
      await expect(
        page.locator(".metric-card").filter({ hasText: "Total customers" }),
      ).toContainText("10");
    if (label === "Customers")
      await expect(
        page.getByRole("cell", { name: "Bhola Variety", exact: true }),
      ).toBeVisible();
    await hold();
    await page.screenshot({ path: `${folder}/${file}.png`, fullPage: true });
    if (label === "Customers") {
      await page
        .getByRole("button", { name: /^Actions for / })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "View", exact: true }).waitFor();
      await page.screenshot({
        path: `${folder}/action-menu.png`,
        fullPage: false,
      });
      await page.keyboard.press("Escape");
    }
  }
  await nav.getByRole("button", { name: "Routes", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Durgapur morning route" })
    .getByRole("button", { name: "Actions for Durgapur morning route" })
    .click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Route name", { exact: true })).toHaveValue(
    "Durgapur morning route",
  );
  await hold();
  await page.screenshot({ path: `${folder}/route-basic.png`, fullPage: true });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await hold();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await hold();
  await page.screenshot({
    path: `${folder}/route-schedule.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review route", exact: true }),
  ).toBeVisible();
  await hold();
  await page.screenshot({ path: `${folder}/route-review.png`, fullPage: true });
  const adminVideo = page.video();
  await adminContext.close();
  adminContext = null;
  await adminVideo.saveAs(`${folder}/admin-walkthrough.webm`);

  salesContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    recordVideo: {
      dir: ".review-assets/demo-videos",
      size: { width: 390, height: 844 },
    },
  });
  const mobile = await salesContext.newPage();
  await mobile.goto(origin);
  await mobile.getByLabel("Username", { exact: true }).fill("vansales_test01");
  await mobile
    .getByLabel("Password", { exact: true })
    .fill(process.env.DEMO_PASSWORD);
  await mobile.getByRole("button", { name: "Sign in", exact: true }).click();
  const customer = mobile
    .getByRole("button")
    .filter({
      has: mobile.getByRole("heading", { name: "Raja Variety", exact: true }),
    });
  await expect(customer).toBeVisible();
  await mobile.waitForTimeout(1600);
  await mobile.screenshot({
    path: `${folder}/mobile-overview.png`,
    fullPage: true,
  });
  await customer.scrollIntoViewIfNeeded();
  await mobile.waitForTimeout(1600);
  await mobile.screenshot({ path: `${folder}/mobile-visits.png` });
  await customer.click();
  await expect(mobile.getByRole("dialog")).toBeVisible();
  await mobile.waitForTimeout(1600);
  await mobile.screenshot({
    path: `${folder}/customer-details.png`,
    fullPage: true,
  });
  await mobile.getByLabel("Visit status").selectOption("visited");
  await mobile
    .getByLabel("Visit notes")
    .fill("Demo visit completed. Customer requested a follow-up next week.");
  await mobile.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(mobile.getByRole("dialog")).toHaveCount(0);
  await mobile.waitForTimeout(1800);
  const mobileVideo = mobile.video();
  await salesContext.close();
  salesContext = null;
  await mobileVideo.saveAs(`${folder}/mobile-walkthrough.webm`);
  writeFileSync(
    `${folder}/capture.json`,
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        browser: browser.version(),
        data: "Disposable in-memory demo; synthetic customer and route data",
        application: "2.0.0",
      },
      null,
      2,
    ),
  );
  console.log(
    "Captured public screenshots and two walkthrough videos in docs/media.",
  );
} finally {
  if (adminContext) await adminContext.close();
  if (salesContext) await salesContext.close();
  await browser.close();
  await app.close();
}
