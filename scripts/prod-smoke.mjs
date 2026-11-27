import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";

const base = process.env.PROD_URL || "https://journey-plan-management.vercel.app";
const password = process.env.DEMO_PASSWORD || "JourneyDemo!2026";
mkdirSync("docs/media", { recursive: true });
const browser = await chromium.launch();
const issues = [];

async function attach(page, label) {
  page.on("pageerror", (error) => issues.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") issues.push(`${label} console: ${message.text()}`);
  });
}

async function axe(page, label) {
  const result = await new AxeBuilder({ page }).analyze();
  console.log(`${label} axe violations: ${result.violations.length}`);
  for (const violation of result.violations)
    console.log(`  ${violation.id} (${violation.impact}): ${violation.help} [${violation.nodes.length}]`);
}

const admin = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await admin.newPage();
await attach(page, "admin");
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await page.screenshot({ path: "docs/media/prod-login.png", fullPage: true });
await page.fill('input[name="username"]', "admin_test");
await page.fill('input[name="password"]', password);
await page.click('button:has-text("Sign in")');
await page.waitForSelector(".admin-shell", { timeout: 30000 });
await page.waitForTimeout(1800);
await page.screenshot({ path: "docs/media/prod-dashboard.png", fullPage: true });
await axe(page, "dashboard");
for (const [label, file] of [
  ["Customers", "prod-customers.png"],
  ["Routes", "prod-routes.png"],
  ["Track Progress", "prod-tracking.png"],
  ["Daily Plans", "prod-daily.png"],
  ["Master data", "prod-masters.png"],
  ["Users", "prod-users.png"],
]) {
  await page.click(`nav[aria-label="Administration modules"] button:has-text("${label}")`);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `docs/media/${file}`, fullPage: true });
  if (label === "Customers") await axe(page, "customers");
}

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const phone = await mobile.newPage();
await attach(phone, "mobile");
await phone.goto(base, { waitUntil: "domcontentloaded" });
await phone.waitForTimeout(1000);
await phone.fill('input[name="username"]', "vansales_test01");
await phone.fill('input[name="password"]', password);
await phone.click('button:has-text("Sign in")');
await phone.waitForSelector(".sales-workspace", { timeout: 30000 });
await phone.waitForTimeout(2200);
await phone.screenshot({ path: "docs/media/prod-mobile-visits.png", fullPage: true });
await axe(phone, "mobile visits");
await phone.locator(".customer-card").first().click();
await phone.waitForSelector(".visit-dialog", { timeout: 15000 });
await phone.waitForTimeout(800);
await phone.screenshot({ path: "docs/media/prod-customer-details.png", fullPage: false });
await axe(phone, "customer details");

console.log("issues", JSON.stringify([...new Set(issues)], null, 2));
await browser.close();
