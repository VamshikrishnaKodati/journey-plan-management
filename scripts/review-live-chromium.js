import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const password = process.env.JOURNEY_REVIEW_PASSWORD;
if (!password)
  throw new Error("Set JOURNEY_REVIEW_PASSWORD for the supplied admin account");
const directory = ".review-assets/chromium-review";
mkdirSync(directory, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const result = {
  reviewedAt: new Date().toISOString(),
  browser: browser.version(),
  modules: [],
  errors,
};
try {
  await page.goto("http://localhost:3001/api/application-update");
  await page.waitForURL(/\/api\/application-shell\?/);
  await page.getByLabel("Username", { exact: true }).fill("admin_test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  const navigation = page.getByRole("navigation", {
    name: "Administration modules",
  });
  for (const [label, heading] of [
    ["Dashboard", "Dashboard"],
    ["Customers", "Customers"],
    ["Users", "Users"],
    ["Routes", "Routes"],
    ["Track Progress", "Track Progress"],
    ["Daily Plans", "Plan the next visit"],
    ["Master data", "Master data"],
  ]) {
    await navigation.getByRole("button", { name: label, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(
      "Something went wrong",
    );
    const violations = (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations;
    const screenshot = `${directory}/${label.toLowerCase().replaceAll(" ", "-")}.png`;
    await page.screenshot({ path: screenshot, fullPage: true });
    result.modules.push({
      name: label,
      screenshot,
      accessibility: violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        affectedElements: nodes.length,
      })),
    });
  }
  await navigation
    .getByRole("button", { name: "Dashboard", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  result.version = await page.locator(".admin-footer").innerText();
  result.reloadPreservesLogin = true;
  expect(errors).toEqual([]);
  expect(result.modules.flatMap((module) => module.accessibility)).toEqual([]);
} catch (error) {
  result.failure = error.message;
  await page.screenshot({ path: `${directory}/failure.png`, fullPage: true });
  process.exitCode = 1;
} finally {
  writeFileSync(
    `${directory}/live-review.json`,
    JSON.stringify(result, null, 2),
  );
  await browser.close();
}
console.log(JSON.stringify(result, null, 2));
