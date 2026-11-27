import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  signIn,
  signOut,
  navigate,
} from "./fixtures.js";

async function openWizard(
  page,
  { name = "Mixed frequency route", code = "FREQ-UI" } = {},
) {
  await signIn(page, "admin_test");
  await navigate(page, "Routes");
  await page.getByRole("button", { name: "Create route", exact: true }).click();
  await page.getByLabel("Route name", { exact: true }).fill(name);
  await page.getByLabel("Route code", { exact: true }).fill(code);
  await page.getByLabel("Country", { exact: true }).fill("India");
  await page.getByLabel("State", { exact: true }).fill("West Bengal");
  await page.getByLabel("City", { exact: true }).fill("Durgapur");
  for (const [label, id] of [
    ["Company", "1"],
    ["Warehouse", "2"],
    ["Vehicle", "3"],
    ["Assignment role", "5"],
    ["Primary employee", "2"],
  ])
    await page
      .getByRole("combobox", { name: label, exact: true })
      .selectOption(id);
  await page.getByRole("button", { name: "Next", exact: true }).click();
}

async function addCustomers(page, frequency, names) {
  await page
    .getByRole("tab", { name: new RegExp(`^${frequency}`) })
    .click();
  await page
    .getByRole("button", { name: "Add customers", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  for (const name of names)
    await dialog
      .getByRole("checkbox", { name: new RegExp(`^${name}`) })
      .check();
  await dialog
    .getByRole("button", { name: "Add selected", exact: true })
    .click();
}

async function addToWeekday(page, day, names) {
  await page.getByRole("tab", { name: /^Weekly/ }).click();
  const card = page.getByRole("region", { name: `${day} schedule` });
  await card
    .getByRole("button", { name: "Add customers", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  for (const name of names)
    await dialog
      .getByRole("checkbox", { name: new RegExp(`^${name}`) })
      .check();
  await dialog
    .getByRole("button", { name: "Add selected", exact: true })
    .click();
}

async function addToMonthDate(page, day, names) {
  await page.getByRole("tab", { name: /^Monthly/ }).click();
  await page
    .getByRole("button", { name: new RegExp(`^${day} of every month`) })
    .click();
  const panel = page.getByRole("region", {
    name: `Customers on date ${day}`,
  });
  await panel
    .getByRole("button", { name: "Add customers", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  for (const name of names)
    await dialog
      .getByRole("checkbox", { name: new RegExp(`^${name}`) })
      .check();
  await dialog
    .getByRole("button", { name: "Add selected", exact: true })
    .click();
}

test("mixed customer recurrences show counts, complete review, saved editing and today's eligible visits", async ({
  page,
}) => {
  test.setTimeout(90000);
  await openWizard(page);
  await addCustomers(page, "Daily", ["Bhola Variety"]);
  await addCustomers(page, "Weekly", ["Bose Electronics"]);
  await addCustomers(page, "Monthly", ["City Provisions"]);
  const counts = page.getByRole("group", { name: "Customer frequency counts" });
  for (const value of [
    "Daily: 1 customer",
    "Weekly: 1 customer",
    "Monthly: 1 customer",
  ])
    await expect(counts).toContainText(value);
  await page.getByRole("tab", { name: /^Daily/ }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Daily customers" }),
  ).toContainText("Bhola Variety");
  await page.getByRole("tab", { name: /^Weekly/ }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Weekly customers" }),
  ).toContainText("Bose Electronics");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await addToWeekday(page, "Mon", ["Bose Electronics"]);
  await addToWeekday(page, "Wed", ["Bose Electronics"]);
  await addToWeekday(page, "Fri", ["Bose Electronics"]);
  for (const day of ["Mon", "Wed", "Fri"])
    await expect(
      page.getByRole("region", { name: `${day} schedule` }),
    ).toContainText("Bose Electronics");
  const me = await (await page.request.get("/api/me")).json();
  const todayNumber = Number(me.date.slice(8, 10));
  await addToMonthDate(page, todayNumber, ["City Provisions"]);
  if (todayNumber !== 31) await addToMonthDate(page, 31, ["City Provisions"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const review = page.locator(".review-panel");
  await expect(review).toContainText("Daily schedule");
  await expect(review).toContainText("Weekly schedule");
  await expect(review).toContainText("Monthly schedule");
  await expect(review).toContainText("Mon");
  await expect(review).toContainText("Date 31");
  await expect(review).toContainText("West Bengal");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `test-results/schedule-review-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", {
      name: "Mixed frequency route",
      exact: true,
    }),
  });
  await expect(row).toContainText("Daily, Weekly, Monthly");
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "View", exact: true }).click();
  const details = page.getByRole("dialog");
  await expect(details).toContainText("Weekly - Mon, Wed, Fri");
  await expect(details).toContainText("Monthly - dates");
  await expect(details).toContainText("West Bengal");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Daily customers" }),
  ).toContainText("Bhola Variety");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("tab", { name: /^Weekly/ }).click();
  await expect(
    page.getByRole("region", { name: "Wed schedule" }),
  ).toContainText("Bose Electronics");
  await page.getByRole("tab", { name: /^Monthly/ }).click();
  await page
    .getByRole("button", { name: new RegExp(`^${todayNumber} of every month`) })
    .click();
  await expect(
    page.getByRole("region", { name: `Customers on date ${todayNumber}` }),
  ).toContainText("City Provisions");
  await page
    .getByRole("button", { name: "Back to routes", exact: true })
    .click();
  await signOut(page);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Bhola Variety", exact: true }),
      }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", {
          name: "City Provisions",
          exact: true,
        }),
      }),
  ).toBeVisible();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "City Provisions", exact: true }),
    })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Monthly - dates");
  await page
    .getByRole("button", { name: "Close customer details", exact: true })
    .click();
  const weekday = new Date(`${me.date}T12:00:00Z`).getUTCDay();
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", {
          name: "Bose Electronics",
          exact: true,
        }),
      }),
  ).toHaveCount([1, 3, 5].includes(weekday) ? 1 : 0);
});

test("weekly days and monthly dates are assigned per customer with accessible controls", async ({
  page,
}) => {
  test.setTimeout(90000);
  await openWizard(page, {
    name: "Day and date route",
    code: "FREQ-DAY",
  });
  await addCustomers(page, "Daily", ["Raja Variety"]);
  await addCustomers(page, "Weekly", ["Bhola Variety", "Bose Electronics"]);
  await addCustomers(page, "Monthly", ["City Provisions", "Dutta Variety"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await addToWeekday(page, "Mon", ["Bhola Variety"]);
  await addToWeekday(page, "Wed", ["Bhola Variety"]);
  await addToWeekday(page, "Fri", ["Bose Electronics"]);
  await expect(
    page.getByRole("region", { name: "Mon schedule" }),
  ).toContainText("Bhola Variety");
  await expect(
    page.getByRole("region", { name: "Wed schedule" }),
  ).toContainText("Bhola Variety");
  await expect(
    page.getByRole("region", { name: "Fri schedule" }),
  ).not.toContainText("Bhola Variety");
  await expect(
    page.getByRole("region", { name: "Fri schedule" }),
  ).toContainText("Bose Electronics");
  await addToMonthDate(page, 1, ["City Provisions"]);
  await addToMonthDate(page, 15, ["City Provisions"]);
  await addToMonthDate(page, 31, ["Dutta Variety"]);
  await page
    .getByRole("button", { name: /^15 of every month/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Customers on date 15" }),
  ).toContainText("City Provisions");
  await expect(
    page.getByRole("region", { name: "Customers on date 15" }),
  ).not.toContainText("Dutta Variety");
  await page.getByRole("tab", { name: /^Daily/ }).click();
  await page.getByLabel("First visit time", { exact: true }).fill("08:00");
  await page
    .getByRole("button", { name: "Apply time to all", exact: true })
    .click();
  await expect(
    page.getByRole("tabpanel", { name: "Daily schedule" }),
  ).toContainText("08:00");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
  ).toBe(false);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  expect(
    await page
      .locator(".date-cell, .weekday-card button")
      .evaluateAll((elements) =>
        elements.some((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width < 44 || rect.height < 44;
        }),
      ),
  ).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `test-results/schedule-monthly-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".review-panel")).toContainText(
    "Monthly schedule",
  );
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  const catalog = await (await page.request.get("/api/admin/catalog")).json();
  const idOf = (name) =>
    catalog.customers.find((customer) => customer.name === name).id;
  const saved = (await (await page.request.get("/api/admin/routes")).json())[0];
  const stops = Object.fromEntries(
    saved.customers.map((stop) => [stop.customer_id, stop]),
  );
  expect(stops[idOf("Raja Variety")].frequency).toBe("daily");
  expect(stops[idOf("Bhola Variety")].weekdays).toEqual([1, 3]);
  expect(stops[idOf("Bose Electronics")].weekdays).toEqual([5]);
  expect(stops[idOf("City Provisions")].month_dates).toEqual([1, 15]);
  expect(stops[idOf("Dutta Variety")].month_dates).toEqual([31]);
  expect(saved.country).toBe("India");
  expect(saved.state).toBe("West Bengal");
  expect(saved.city).toBe("Durgapur");
});
