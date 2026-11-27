import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  signIn,
  navigate,
  signOut,
  createRoute,
  mutationHeaders,
} from "./fixtures.js";

test("admin dashboard has live counts and navigation to every module", async ({
  page,
}) => {
  await signIn(page, "admin_test");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".metric-card").filter({ hasText: "Total customers" }),
  ).toContainText("10");
  await expect(
    page.locator(".metric-card").filter({ hasText: "Total routes" }),
  ).toContainText("0");
  for (const label of [
    "Customers",
    "Users",
    "Routes",
    "Track Progress",
    "Daily Plans",
    "Master data",
    "Dashboard",
  ]) {
    await navigate(page, label);
    await expect(page.getByRole("main")).toBeVisible();
  }
  await page.screenshot({
    path: `test-results/dashboard-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("four-step route wizard configures assignments, customer sequence, schedule and review", async ({
  page,
}) => {
  test.setTimeout(60000);
  await signIn(page, "admin_test");
  await navigate(page, "Routes");
  await page.getByRole("button", { name: "Create route", exact: true }).click();
  const name = `Market ${randomUUID().slice(0, 6)}`;
  await page.getByLabel("Route name", { exact: true }).fill(name);
  await page
    .getByLabel("Route code", { exact: true })
    .fill(`R-${randomUUID().slice(0, 8)}`);
  await page
    .getByRole("combobox", { name: "Company", exact: true })
    .selectOption("1");
  await page
    .getByRole("combobox", { name: "Warehouse", exact: true })
    .selectOption("2");
  await page
    .getByRole("combobox", { name: "Vehicle", exact: true })
    .selectOption("3");
  await page
    .getByRole("combobox", { name: "Assignment role", exact: true })
    .selectOption("5");
  await page
    .getByRole("combobox", { name: "Primary employee", exact: true })
    .selectOption("2");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Bhola Variety/ }).check();
  await page.getByRole("checkbox", { name: /^Bose Electronics/ }).check();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const daily = page.getByRole("tabpanel", { name: "Daily schedule" });
  const bhola = daily.getByRole("row").filter({ hasText: "Bhola Variety" });
  await bhola
    .getByRole("button", { name: "Actions for Bhola Variety" })
    .click();
  await page
    .getByRole("menuitem", { name: "Edit Timing", exact: true })
    .click();
  await page.getByLabel("Duration (minutes)", { exact: true }).fill("45");
  await page
    .getByRole("combobox", { name: "Priority", exact: true })
    .selectOption("high");
  await page.getByRole("button", { name: "Apply Timing", exact: true }).click();
  await expect(
    daily.getByRole("row").filter({ hasText: "Bose Electronics" }),
  ).toContainText("09:45");
  await bhola
    .getByRole("button", { name: "Actions for Bhola Variety" })
    .click();
  await page.getByRole("menuitem", { name: "Move Later", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review route" }),
  ).toBeVisible();
  await expect(page.locator(".review-panel")).toContainText("09:30");
  await expect(page.locator(".review-panel")).toContainText("high");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `test-results/route-review-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Arun Kumar");
  await expect(row).toContainText("Active");
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Route name", { exact: true })).toHaveValue(
    name,
  );
  await page
    .getByRole("button", { name: "Back to routes", exact: true })
    .click();
  await signOut(page);
  await signIn(page);
  await page
    .getByRole("combobox", { name: "Today’s route", exact: true })
    .selectOption({ label: name });
  await expect(
    page.getByRole("button").filter({
      has: page.getByRole("heading", { name: "Bhola Variety", exact: true }),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button").filter({
      has: page.getByRole("heading", { name: "Bhola Variety", exact: true }),
    }),
  ).toContainText("09:30");
});

test("customer maintenance, CSV preview, import and export work together", async ({
  page,
}) => {
  test.setTimeout(60000);
  await signIn(page, "admin_test");
  await navigate(page, "Customers");
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  const code = `C-${randomUUID().slice(0, 6)}`;
  await page
    .getByLabel("Customer name", { exact: true })
    .fill("Lake Market Test");
  await page.getByLabel("Customer code", { exact: true }).fill(code);
  await page.getByLabel("Address", { exact: true }).fill("10 Lake Road");
  await page.getByLabel("Contact number", { exact: true }).fill("9876543210");
  await page
    .getByRole("combobox", { name: "Company", exact: true })
    .selectOption("1");
  await page
    .getByRole("combobox", { name: "Stockist", exact: true })
    .selectOption("4");
  await page.getByLabel("Latitude", { exact: true }).fill("23.55");
  await page.getByLabel("Longitude", { exact: true }).fill("87.30");
  await page
    .getByRole("button", { name: "Save customer", exact: true })
    .click();
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row).toContainText("Durgapur Distribution");
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await page
    .getByLabel("Customer name", { exact: true })
    .fill("Lake Market Updated");
  await page
    .getByRole("button", { name: "Save customer", exact: true })
    .click();
  await expect(row).toContainText("Lake Market Updated");
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  const upload = page.getByLabel("CSV file", { exact: true });
  await upload.setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "name,code,address,phone,company_id\r\nBroken,BAD-C,No phone,,1",
    ),
  });
  await page.getByRole("button", { name: "Validate CSV" }).click();
  await expect(page.getByText("Row 2:", { exact: false })).toBeVisible();
  await upload.setInputFiles({
    name: "good.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `name,code,address,phone,company_id\r\nImported Shop,CSV-${randomUUID().slice(0, 6)},20 Main Road,9876543211,1`,
    ),
  });
  await page.getByRole("button", { name: "Validate CSV" }).click();
  await expect(
    page.getByRole("heading", { name: "1 rows ready to import" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(
    page.getByRole("heading", { name: "1 customers imported" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "Imported Shop" }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("customers.csv");
});

test("master records and user accounts can be maintained", async ({ page }) => {
  await signIn(page, "admin_test");
  await navigate(page, "Master data");
  await page.getByRole("button", { name: "Add record", exact: true }).click();
  const company = `Company ${randomUUID().slice(0, 5)}`;
  await page.getByLabel("Name", { exact: true }).fill(company);
  await page.getByRole("button", { name: "Save record" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: company }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Warehouses", exact: true }).click();
  await page.getByRole("button", { name: "Add record", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("North Warehouse");
  await page
    .getByRole("combobox", { name: "Company", exact: true })
    .selectOption({ label: company });
  await page.getByRole("button", { name: "Save record" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "North Warehouse" }),
  ).toContainText(company);
  await navigate(page, "Users");
  await page.getByRole("button", { name: "Add user", exact: true }).click();
  const username = `sales_${randomUUID().slice(0, 6)}`;
  await page.getByLabel("Full name").fill("New Salesperson");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page
    .getByRole("combobox", { name: "Employee role", exact: true })
    .selectOption("5");
  await page.getByLabel("Password", { exact: true }).fill("SafePassword!2026");
  await page.getByRole("button", { name: "Save user", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: username });
  await expect(row).toContainText("Active");
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Deactivate", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm deactivate", exact: true })
    .click();
  await expect(row).toContainText("Inactive");
});

test("mobile route map, unplanned visit, customer context and admin progress are integrated", async ({
  page,
  request,
}) => {
  test.setTimeout(60000);
  await createRoute(request);
  const catalog = await (await request.get("/api/admin/catalog")).json();
  for (const id of [1, 2]) {
    const customer = catalog.customers.find((customer) => customer.id === id);
    const result = await request.post(`/api/admin/customers/${id}`, {
      headers: mutationHeaders,
      data: {
        ...customer,
        latitude: 23.55 + id * 0.005,
        longitude: 87.3 + id * 0.005,
      },
    });
    expect(result.ok()).toBeTruthy();
  }
  await signIn(page);
  await expect(
    page.getByRole("button").filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    }),
  ).toContainText("09:00");
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.getByRole("button", { name: "Map view", exact: true }).click();
  await expect(page.locator(".visit-map-marker")).toHaveCount(2);
  expect(
    await page
      .locator(".visit-map-marker")
      .first()
      .evaluate((marker) => marker.getBoundingClientRect().width),
  ).toBeGreaterThanOrEqual(44);
  await page.getByTitle("Raja Variety", { exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Sumit Traders");
  await expect(page.getByRole("dialog")).toContainText("General Trade");
  await page.getByRole("button", { name: "Close customer details" }).click();
  await page.getByRole("button", { name: "List view", exact: true }).click();
  await page
    .getByRole("button", { name: "Add unplanned visit", exact: true })
    .click();
  await page
    .locator(".unplanned-candidates .assignment-row")
    .filter({ hasText: "Puja Electronics" })
    .getByRole("button", { name: "Add visit", exact: true })
    .click();
  await expect(
    page.getByRole("button").filter({
      has: page.getByRole("heading", {
        name: "Puja Electronics",
        exact: true,
      }),
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Unplanned/ }).click();
  await expect(page.locator(".customer-card")).toHaveCount(1);
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Puja Electronics", exact: true }),
    })
    .click();
  await page.getByLabel("Visit status").selectOption("visited");
  await page.getByLabel("Visit notes").fill("Extra customer visited");
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sync visits", exact: true }),
  ).toBeEnabled();
  await signOut(page);
  await signIn(page, "admin_test");
  await navigate(page, "Track Progress");
  await page
    .getByRole("combobox", { name: "Visit outcome", exact: true })
    .selectOption("visited");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Puja Electronics" });
  await expect(row).toContainText("Visited");
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "View Visit", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Extra customer visited",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.screenshot({
    path: `test-results/tracking-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("admin modules are responsive and pass automated accessibility checks", async ({
  page,
}) => {
  test.setTimeout(60000);
  await signIn(page, "admin_test");
  for (const label of [
    "Dashboard",
    "Customers",
    "Users",
    "Routes",
    "Track Progress",
    "Master data",
  ]) {
    await navigate(page, label);
    await expect(page.getByRole("main")).toBeVisible();
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBeFalsy();
  }
});

test("expired administrator sessions return to sign-in instead of stranding the user", async ({
  page,
}) => {
  await signIn(page, "admin_test");
  await expect(page.locator(".metric-card").first()).toBeVisible();
  await page.request.post("/api/test/expire-sessions", {
    headers: { "x-e2e-secret": process.env.E2E_SECRET || "e2e" },
  });
  await page
    .getByRole("button", { name: "Refresh dashboard", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
