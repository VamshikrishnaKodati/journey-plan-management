import { expect, request as requestFactory } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";
import { randomUUID } from "node:crypto";
import {
  test,
  createPlan,
  createRoute,
  signIn,
  navigate,
  mutationHeaders,
} from "./fixtures.js";

async function metric(page, label, value) {
  await expect(
    page
      .locator(".progress-metrics > div")
      .filter({
        has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }),
      })
      .locator("dd"),
  ).toHaveText(String(value));
}
async function search(page) {
  const response = page.waitForResponse(
    (res) =>
      res.url().includes("/api/admin/progress?") &&
      res.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Search", exact: true }).click();
  expect((await response).ok()).toBeTruthy();
  await expect(
    page.getByText("Refreshing progress...", { exact: true }),
  ).toHaveCount(0);
}
async function action(page, row, label) {
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
}

test("progress summary, range, sorting, pagination, read-only details and full filtered CSV", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { date } = await createPlan(request, {
    name: "Daily performance",
    customerIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  });
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  await createPlan(request, {
    name: "Future team assignment",
    date: tomorrow,
    userId: 3,
    customerIds: [1, 2],
  });
  const login = await request.post("/api/login", {
    headers: mutationHeaders,
    data: { username: "vansales_test01", password: "JourneyDemo!2026" },
  });
  expect(login.ok()).toBeTruthy();
  const today = await (await request.get("/api/today")).json();
  const outcomes = [
    "visited",
    "visited",
    "visited",
    "visited",
    "visited",
    "pending",
    "pending",
    "missed",
    "zero_sales",
    "zero_sales",
  ];
  for (let i = 0; i < today.stops.length; i++) {
    if (outcomes[i] === "pending") continue;
    const response = await request.post(
      `/api/stops/${today.stops[i].id}/actions`,
      {
        headers: mutationHeaders,
        data: {
          operationId: randomUUID(),
          version: 0,
          status: outcomes[i],
          notes: `Field note ${i}`,
          ...(i === 0
            ? {
                order: {
                  description: "Synthetic demonstration goods",
                  quantity: 2,
                  unitPrice: "4250.00",
                },
              }
            : {}),
        },
      },
    );
    expect(response.ok()).toBeTruthy();
  }
  await signIn(page, "admin_test");
  await navigate(page, "Track Progress");
  await metric(page, "Total Visits", 10);
  await metric(page, "Visited", 5);
  await metric(page, "Pending", 2);
  await metric(page, "Missed", 1);
  await metric(page, "Zero Sales", 2);
  await expect(page.locator(".progress-completion")).toContainText("70%");
  await expect(page.locator(".progress-completion")).toContainText(
    "7 completed visits out of 10",
  );
  await expect(page.locator(".progress-metrics")).toContainText("8,500");
  expect(
    await page
      .locator(".progress-metrics > div")
      .evaluateAll((nodes) =>
        nodes.every(
          (node) =>
            node.querySelector("dd").getBoundingClientRect().top >=
            node.querySelector("dt").getBoundingClientRect().bottom,
        ),
      ),
  ).toBeTruthy();
  const customer = today.stops[0];
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: customer.name, exact: false }),
  });
  await action(page, row, "View Visit");
  await expect(page.getByRole("dialog")).toContainText("Field note 0");
  await expect(page.getByRole("dialog")).toContainText(
    "Synthetic demonstration goods",
  );
  await expect(page.getByRole("dialog")).toContainText("Last updated");
  await expect(
    page.getByRole("dialog").locator("input,select,textarea"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await action(page, row, "View Sales Order");
  await expect(page.getByRole("dialog")).toContainText(
    "Synthetic demonstration goods",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await action(page, row, "View Visit Notes");
  await expect(page.getByRole("dialog")).toContainText("Field note 0");
  await expect(page.getByRole("dialog")).toContainText("Last updated");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document
      .querySelectorAll(".table-wrap")
      .forEach((node) => (node.scrollLeft = 0));
  });
  await page.screenshot({
    path: test.info().outputPath("progress-summary.png"),
    fullPage: true,
  });
  await page.getByLabel("To Date", { exact: true }).fill(tomorrow);
  await search(page);
  await metric(page, "Total Visits", 12);
  await expect(
    page.getByRole("navigation", { name: "Progress pagination" }),
  ).toContainText("1-10 of 12");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(
    page.getByRole("navigation", { name: "Progress pagination" }),
  ).toContainText("Page 2 of 2");
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export progress CSV", exact: true })
    .click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe(
    `visit-progress-${date}-to-${tomorrow}.csv`,
  );
  const csv = Papa.parse(await readFile(await file.path(), "utf8"), {
    header: true,
  }).data;
  expect(csv).toHaveLength(12);
  expect(csv.filter((item) => item.notes === "Field note 0")).toHaveLength(1);
  expect(csv.reduce((total, item) => total + Number(item.sales_inr), 0)).toBe(
    8500,
  );
  await page.getByRole("button", { name: "Customer", exact: true }).click();
  await expect(
    page.getByRole("columnheader", { name: /Customer/ }),
  ).toHaveAttribute("aria-sort", "ascending");
  const names = await page.locator("tbody tr td:first-child").allTextContents();
  expect(names).toEqual(
    [...names].sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }),
    ),
  );
  await page.getByLabel("Customer search").fill(customer.code);
  await search(page);
  await metric(page, "Total Visits", 2);
  const filteredDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export progress CSV", exact: true })
    .click();
  const filtered = Papa.parse(
    await readFile(await (await filteredDownload).path(), "utf8"),
    { header: true },
  ).data;
  expect(filtered).toHaveLength(2);
  expect(filtered.every((item) => item.code === customer.code)).toBeTruthy();
  await page
    .getByRole("combobox", { name: "Visit outcome", exact: true })
    .selectOption("zero_sales");
  await search(page);
  await metric(page, "Total Visits", 0);
  await expect(
    page.getByText("No visits match these filters", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Export progress CSV", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await metric(page, "Total Visits", 10);
  await expect(page.getByLabel("To Date", { exact: true })).toHaveValue(date);
  expect(errors).toEqual([]);
});

test("route, employee, plan and recurrence filters; refresh observes newly synchronized visits", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  const login = await request.post("/api/login", {
    headers: mutationHeaders,
    data: { username: "admin_test", password: "JourneyDemo!2026" },
  });
  const me = await login.json();
  const route = await createRoute(request, {
    name: "Mixed field route",
    customers: [
      { customer_id: 1, duration: 20, priority: "normal", frequency: "daily" },
      {
        customer_id: 2,
        duration: 20,
        priority: "normal",
        frequency: "weekly",
        weekdays: [new Date(`${me.date}T12:00:00Z`).getUTCDay()],
      },
      {
        customer_id: 3,
        duration: 20,
        priority: "normal",
        frequency: "monthly",
        month_dates: [Number(me.date.slice(8, 10))],
      },
    ],
  });
  await createPlan(request, {
    name: "Aardvark team assignment",
    userId: 3,
    customerIds: [4],
  });
  await signIn(page, "admin_test");
  await navigate(page, "Track Progress");
  await metric(page, "Total Visits", 4);
  await page.getByRole("button", { name: "Route / plan", exact: true }).click();
  await expect(
    page.locator("tbody tr").first().locator("td").nth(1),
  ).toContainText("Mixed field route");
  await page.getByRole("button", { name: "Route / plan", exact: true }).click();
  await expect(
    page.locator("tbody tr").first().locator("td").nth(1),
  ).toContainText("One-day assignment");
  await page
    .getByRole("combobox", { name: "Route", exact: true })
    .selectOption(String(route.id));
  await page
    .getByRole("combobox", { name: "Visit Frequency", exact: true })
    .selectOption("monthly");
  await search(page);
  await metric(page, "Total Visits", 1);
  await expect(page.locator("tbody")).toContainText("Monthly");
  const result = await (
    await page.request.get(
      `/api/admin/progress?routeId=${route.id}&frequency=monthly`,
    )
  ).json();
  const stop = result.stops[0];
  const sales = await requestFactory.newContext({
    baseURL: test.info().project.use.baseURL,
  });
  try {
    await sales.post("/api/login", {
      headers: mutationHeaders,
      data: { username: "vansales_test01", password: "JourneyDemo!2026" },
    });
    const saved = await sales.post(`/api/stops/${stop.id}/actions`, {
      headers: mutationHeaders,
      data: {
        operationId: randomUUID(),
        version: 0,
        status: "zero_sales",
        notes: "Synchronized while administrator monitors",
      },
    });
    expect(saved.ok()).toBeTruthy();
  } finally {
    await sales.dispose();
  }
  await page
    .getByRole("button", { name: "Refresh progress", exact: true })
    .click();
  await metric(page, "Zero Sales", 1);
  await expect(page.locator(".progress-completion")).toContainText("100%");
  const option = await page
    .getByRole("combobox", { name: "Journey Plan", exact: true })
    .locator("option")
    .filter({ hasText: "Mixed field route" })
    .getAttribute("value");
  await page
    .getByRole("combobox", { name: "Journey Plan", exact: true })
    .selectOption(option);
  await search(page);
  await metric(page, "Total Visits", 1);
  await page
    .getByRole("combobox", { name: "Salesperson", exact: true })
    .selectOption("3");
  await search(page);
  await metric(page, "Total Visits", 0);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await metric(page, "Total Visits", 4);
  await page
    .getByRole("combobox", { name: "Visit Frequency", exact: true })
    .selectOption("weekly");
  await search(page);
  await metric(page, "Total Visits", 1);
  await expect(page.locator("tbody")).toContainText("Weekly");
  await page.getByLabel("Customer search").fill(stop.name);
  await page
    .getByRole("combobox", { name: "Visit Frequency", exact: true })
    .selectOption("");
  await search(page);
  await metric(page, "Total Visits", 1);
  const row = page.locator("tbody tr");
  await action(page, row, "View Sales Order");
  await expect(page.getByRole("dialog")).toContainText(
    "No sales orders recorded",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByLabel("From Date", { exact: true }).fill("2099-01-01");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "From Date on or before To Date",
  );
});

test("progress filters and menus support keyboard, touch targets, mobile layout and automated accessibility", async ({
  page,
  request,
}) => {
  test.setTimeout(60000);
  await createPlan(request);
  await signIn(page, "admin_test");
  await navigate(page, "Track Progress");
  await metric(page, "Total Visits", 5);
  const trigger = page
    .locator("tbody tr")
    .first()
    .getByRole("button", { name: /^Actions for / });
  await trigger.focus();
  await trigger.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "View Visit", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "View Sales Order", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze()
  ).violations;
  expect(violations).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
  ).toBeFalsy();
  const small = await page
    .locator("main button,main input,main select")
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const r = node.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
        })
        .map((node) => ({
          text: node.textContent,
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
        })),
    );
  expect(small).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: test.info().outputPath("progress-responsive.png"),
    fullPage: true,
  });
});
