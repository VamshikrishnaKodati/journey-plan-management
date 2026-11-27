import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { test, signIn, signOut, navigate } from "./fixtures.js";

async function openWizard(page, { from, to } = {}) {
  await signIn(page, "admin_test");
  await navigate(page, "Routes");
  await page.getByRole("button", { name: "Create route", exact: true }).click();
  await page
    .getByLabel("Route name", { exact: true })
    .fill("Compact schedule route");
  await page.getByLabel("Route code", { exact: true }).fill("COMPACT-1");
  if (from) await page.getByLabel("Valid from", { exact: true }).fill(from);
  if (to) await page.getByLabel("Valid to", { exact: true }).fill(to);
  await page.getByLabel("Country", { exact: true }).fill("India");
  await page.getByLabel("State", { exact: true }).fill("West Bengal");
  await page.getByLabel("City", { exact: true }).fill("Durgapur");
  for (const [name, id] of [
    ["Company", "1"],
    ["Warehouse", "2"],
    ["Vehicle", "3"],
    ["Assignment role", "5"],
    ["Primary employee", "2"],
  ])
    await page.getByRole("combobox", { name, exact: true }).selectOption(id);
  await page.getByRole("button", { name: "Next", exact: true }).click();
}
async function choose(page, frequency, names) {
  await page
    .getByRole("tablist", { name: "Visit frequencies", exact: true })
    .getByRole("tab", { name: new RegExp(`^${frequency}`) })
    .click();
  for (const name of names)
    await page.getByRole("checkbox", { name: new RegExp(`^${name}`) }).check();
}
async function scheduleTab(page, name) {
  await page
    .getByRole("tablist", { name: "Schedule frequencies", exact: true })
    .getByRole("tab", { name: new RegExp(`^${name}`) })
    .click();
}
async function weekday(page, day) {
  await scheduleTab(page, "Weekly");
  await page
    .getByRole("tablist", { name: "Weekdays" })
    .getByRole("tab", { name: new RegExp(`^${day}`) })
    .click();
  return page.getByRole("tabpanel", { name: `${day} schedule`, exact: true });
}
async function monthDate(page, day) {
  await scheduleTab(page, "Monthly");
  await page
    .getByRole("button", { name: new RegExp(`^${day} of every month,`) })
    .click();
  return page.getByRole("region", {
    name: `Customers on date ${day}`,
    exact: true,
  });
}
async function add(page, panel, names) {
  await panel
    .getByRole("button", { name: "Add Customers", exact: true })
    .click();
  for (const name of names)
    await page
      .getByRole("dialog")
      .getByRole("checkbox", { name: new RegExp(`^${name}`) })
      .check();
  await page.getByRole("button", { name: "Add selected", exact: true }).click();
}
async function action(page, panel, name, verb) {
  await panel
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: `Actions for ${name}`, exact: true })
    .click();
  await page.getByRole("menuitem", { name: verb, exact: true }).click();
}
async function edit(page, panel, name, { time, duration, priority } = {}) {
  await action(page, panel, name, "Edit Timing");
  if (time) {
    await page
      .getByRole("checkbox", {
        name: "Calculate time automatically",
        exact: true,
      })
      .uncheck();
    await page.getByLabel("Visit time", { exact: true }).fill(time);
  }
  if (duration)
    await page
      .getByLabel("Duration (minutes)", { exact: true })
      .fill(String(duration));
  if (priority)
    await page
      .getByRole("combobox", { name: "Priority", exact: true })
      .selectOption(priority);
  await page.getByRole("button", { name: "Apply Timing", exact: true }).click();
}
async function snapshot(page, name) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document
      .querySelectorAll(".table-wrap")
      .forEach((node) => (node.scrollLeft = 0));
  });
  await page.screenshot({
    path: test.info().outputPath(name + ".png"),
    fullPage: true,
  });
}

test("compact selection supports search, bulk selection, frequency moves, sequencing and saved timing", async ({
  page,
}) => {
  test.setTimeout(120000);
  await openWizard(page);
  await page.getByLabel("Search customers", { exact: true }).fill("Variety");
  await page
    .getByRole("checkbox", {
      name: "Select all matching customers",
      exact: true,
    })
    .check();
  await expect(page.locator(".selection-total")).toContainText("3");
  await page
    .getByRole("checkbox", {
      name: "Select all matching customers",
      exact: true,
    })
    .uncheck();
  await expect(page.locator(".selection-total")).toContainText("0");
  await page.getByLabel("Search customers", { exact: true }).clear();
  await choose(page, "Daily", ["Bhola Variety", "Bose Electronics"]);
  await choose(page, "Weekly", ["Bhola Variety"]);
  await expect(
    page
      .getByRole("tablist", { name: "Visit frequencies", exact: true })
      .getByRole("tab", { name: /^Daily/ }),
  ).toContainText("1 customer");
  await page.getByRole("checkbox", { name: /^Bhola Variety/ }).uncheck();
  await choose(page, "Daily", ["Bhola Variety"]);
  await choose(page, "Weekly", ["City Provisions"]);
  await choose(page, "Monthly", ["Dutta Variety"]);
  await expect(page.locator(".selection-total")).toContainText("4");
  expect(
    await page
      .locator(".compact-customer-row")
      .evaluateAll((rows) =>
        rows.every((row) => row.getBoundingClientRect().height <= 72),
      ),
  ).toBeTruthy();
  await snapshot(page, "compact-customers");
  await expect(
    page.getByRole("button", { name: "Next", exact: true }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const daily = page.getByRole("tabpanel", {
    name: "Daily schedule",
    exact: true,
  });
  // Selection order remains stable: Bose was retained while Bhola moved back into Daily.
  await expect(daily.locator("tbody tr").first()).toContainText(
    "Bose Electronics",
  );
  if (test.info().project.name === "desktop-chromium")
    await daily
      .getByRole("button", { name: /^Drag to reorder .*Bose Electronics/ })
      .dragTo(daily.getByRole("row").filter({ hasText: "Bhola Variety" }));
  else await action(page, daily, "Bose Electronics", "Move Later");
  await expect(daily.locator("tbody tr").first()).toContainText(
    "Bhola Variety",
  );
  await edit(page, daily, "Bhola Variety", {
    time: "09:15",
    duration: 45,
    priority: "high",
  });
  await expect(
    daily.getByRole("row").filter({ hasText: "Bose Electronics" }),
  ).toContainText("10:00");
  await page.getByLabel("First visit time", { exact: true }).fill("08:00");
  await page
    .getByRole("button", { name: "Apply Time to All", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Custom times cleared");
  await expect(
    daily.getByRole("row").filter({ hasText: "Bhola Variety" }),
  ).toContainText("08:00");
  await edit(page, daily, "Bhola Variety", { time: "08:15" });
  await add(page, await weekday(page, "Mon"), ["City Provisions"]);
  await add(page, await weekday(page, "Wed"), ["City Provisions"]);
  for (const day of [1, 15, 31])
    await add(page, await monthDate(page, day), ["Dutta Variety"]);
  await snapshot(page, "compact-monthly");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".review-panel")).toContainText(
    "Daily: 2 customers",
  );
  await expect(page.locator(".review-panel")).toContainText("Date 31");
  await expect(page.locator(".review-panel")).toContainText("Daily: 08:15");
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "Compact schedule route", exact: true }),
  ).toBeVisible();
  const saved = (await (await page.request.get("/api/admin/routes")).json())[0];
  expect(saved.customers.map((stop) => stop.customer_id)).toEqual([
    4, 10, 9, 2,
  ]);
  expect(saved.customers[0].visit_times).toEqual({ daily: "08:15" });
  expect(saved.customers[0].duration).toBe(45);
  expect(saved.customers[0].priority).toBe("high");
  expect(saved.customers[2].weekdays).toEqual([1, 3]);
  expect(saved.customers[3].month_dates).toEqual([1, 15, 31]);
});

test("day and date timing edit round-trips and combined preview matches generated Journey Plan", async ({
  page,
}) => {
  test.setTimeout(120000);
  await openWizard(page, { from: "2026-12-01", to: "2026-12-31" });
  await choose(page, "Daily", ["Bhola Variety", "Bose Electronics"]);
  await choose(page, "Weekly", ["City Provisions"]);
  await choose(page, "Monthly", ["Dutta Variety"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const tue = await weekday(page, "Tue");
  await add(page, tue, ["City Provisions"]);
  await edit(page, tue, "City Provisions", { time: "10:30" });
  await expect(
    tue.locator("tbody tr").first().locator("td").first(),
  ).toHaveText("1");
  const day = await monthDate(page, 15);
  await add(page, day, ["Dutta Variety"]);
  await edit(page, day, "Dutta Variety", { time: "11:15" });
  await expect(
    day.locator("tbody tr").first().locator("td").first(),
  ).toHaveText("1");
  await page.getByLabel("Preview date", { exact: true }).fill("2026-12-15");
  const preview = page.getByRole("region", {
    name: "Journey Plan preview",
    exact: true,
  });
  await expect(preview.locator("tbody tr")).toHaveCount(4);
  expect(
    await preview.locator("tbody tr td:last-child").allTextContents(),
  ).toEqual(["09:00", "09:30", "10:30", "11:15"]);
  await expect(preview).toContainText("11:45");
  await snapshot(page, "combined-preview");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  const response = await page.request.get(
    "/api/admin/progress?date=2026-12-15",
  );
  expect(response.ok()).toBeTruthy();
  const generated = await response.json();
  expect(generated.stops.map((stop) => stop.scheduled_time)).toEqual([
    "09:00",
    "09:30",
    "10:30",
    "11:15",
  ]);
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", {
      name: "Compact schedule route",
      exact: true,
    }),
  });
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    (await weekday(page, "Tue"))
      .getByRole("row")
      .filter({ hasText: "City Provisions" }),
  ).toContainText("10:30");
  await expect(
    (await monthDate(page, 15))
      .getByRole("row")
      .filter({ hasText: "Dutta Variety" }),
  ).toContainText("11:15");
  await page
    .getByRole("button", { name: "Back to routes", exact: true })
    .click();
  await signOut(page);
  await signIn(page);
  const today = await (await page.request.get("/api/today")).json();
  expect(today.plans).toHaveLength(0);
});

test("validation waits for Next, checks cross-frequency conflicts and retains accessible responsive controls", async ({
  page,
}) => {
  test.setTimeout(120000);
  await openWizard(page, { from: "2026-11-01", to: "2026-12-31" });
  await choose(page, "Daily", ["Bhola Variety"]);
  await choose(page, "Weekly", ["Bose Electronics"]);
  await choose(page, "Monthly", ["City Provisions"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await scheduleTab(page, "Weekly");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "needs at least one weekly day",
  );
  const monday = await weekday(page, "Mon");
  await add(page, monday, ["Bose Electronics"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "needs at least one monthly date",
  );
  const monthly = await monthDate(page, 30);
  await add(page, monthly, ["City Provisions"]);
  await edit(page, await weekday(page, "Mon"), "Bose Electronics", {
    time: "11:00",
    duration: 60,
  });
  await edit(page, await monthDate(page, 30), "City Provisions", {
    time: "11:30",
  });
  await page.getByLabel("Preview date", { exact: true }).fill("2026-11-27");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("2026-11-30");
  await edit(page, await monthDate(page, 30), "City Provisions", {
    time: "12:00",
  });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review route", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await monthDate(page, 30);
  expect(
    await page
      .locator(".schedule-date-grid")
      .evaluate(
        (node) => getComputedStyle(node).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(7);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
  ).toBeFalsy();
  expect(
    await page
      .locator(
        ".date-cell,.weekday-tabs button,.frequency-choices button,.record-action-trigger,.sequence-handle,.wizard-navigation button",
      )
      .evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            const r = node.getBoundingClientRect();
            return (
              r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44)
            );
          })
          .map((node) => node.textContent),
      ),
  ).toEqual([]);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await snapshot(page, "schedule-accessibility");
});
