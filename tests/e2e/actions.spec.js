import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  signIn,
  signOut,
  navigate,
  createPlan,
  createRoute,
} from "./fixtures.js";

async function menu(page, row, action) {
  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}
async function toggle(page, row, action) {
  await menu(page, row, action);
  await page
    .getByRole("button", {
      name: `Confirm ${action.toLowerCase()}`,
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    row.getByRole("cell", {
      name: action === "Deactivate" ? "Inactive" : "Active",
      exact: true,
    }),
  ).toBeVisible();
}

test("customer action menu supports keyboard, read-only view, edit, cancellation and status refresh", async ({
  page,
  request,
}) => {
  test.setTimeout(60000);
  await createPlan(request);
  await signIn(page, "admin_test");
  await navigate(page, "Customers");
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: "Raja Variety", exact: true }),
  });
  const trigger = row.getByRole("button", { name: "Actions for Raja Variety" });
  await trigger.focus();
  await trigger.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "View", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("menuitem", { name: "Activate", exact: true }),
  ).toHaveCount(0);
  const small = await page.getByRole("menuitem").evaluateAll(
    (nodes) =>
      nodes.filter((node) => {
        const r = node.getBoundingClientRect();
        return r.width < 44 || r.height < 44;
      }).length,
  );
  expect(small).toBe(0);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: `test-results/actions-menu-${test.info().project.name}.png`,
  });
  await page
    .getByRole("menuitem", { name: "View", exact: true })
    .press("Escape");
  await expect(trigger).toBeFocused();
  await menu(page, row, "View");
  await expect(page.getByRole("dialog")).toContainText("Raja Variety");
  await expect(
    page.getByRole("dialog").locator("input,select,textarea"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await menu(page, row, "Edit");
  await expect(page.getByLabel("Customer name", { exact: true })).toHaveValue(
    "Raja Variety",
  );
  await expect(page.getByLabel("Active customer")).toBeDisabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await menu(page, row, "Deactivate");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    row.getByRole("cell", { name: "Active", exact: true }),
  ).toBeVisible();
  await toggle(page, row, "Deactivate");
  await expect(page.getByRole("status")).toContainText(
    "Raja Variety deactivated",
  );
  await toggle(page, row, "Activate");
  const catalog = await (await page.request.get("/api/admin/data")).json();
  expect(catalog.plans[0].customer_count).toBe(5);
});

test("all five master types share view, edit and confirmed status actions", async ({
  page,
}) => {
  test.setTimeout(120000);
  await signIn(page, "admin_test");
  await navigate(page, "Master data");
  for (const [kind, label] of [
    ["company", "Companies"],
    ["warehouse", "Warehouses"],
    ["vehicle", "Vehicles"],
    ["role", "Employee roles"],
    ["stockist", "Stockists"],
  ]) {
    await page
      .getByRole("navigation", { name: "Master types" })
      .getByRole("button", { name: label, exact: true })
      .click();
    await page.getByRole("button", { name: "Add record", exact: true }).click();
    const name = `Action ${kind}`;
    await page.getByLabel("Name", { exact: true }).fill(name);
    if (["warehouse", "vehicle", "stockist"].includes(kind))
      await page
        .getByRole("combobox", { name: "Company", exact: true })
        .selectOption("1");
    await page
      .getByRole("button", { name: "Save record", exact: true })
      .click();
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name, exact: true }) });
    await menu(page, row, "View");
    await expect(page.getByRole("dialog")).toContainText(name);
    await expect(page.getByRole("dialog").locator("input")).toHaveCount(0);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await menu(page, row, "Edit");
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await toggle(page, row, "Deactivate");
    await toggle(page, row, "Activate");
  }
});

test("user menu protects own administrator account and dependency failures remain visible", async ({
  page,
}) => {
  await signIn(page, "admin_test");
  await navigate(page, "Users");
  const own = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: "admin_test", exact: true }),
  });
  await own.getByRole("button", { name: /^Actions for / }).click();
  await expect(
    page.getByRole("menuitem", { name: "Deactivate", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("menuitem", { name: "View", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toContainText("password_hash");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const employee = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: "vansales_test01", exact: true }),
  });
  await toggle(page, employee, "Deactivate");
  await toggle(page, employee, "Activate");
  await navigate(page, "Master data");
  const company = page.getByRole("row").filter({
    has: page.getByRole("cell", {
      name: "Durgapur Distribution",
      exact: true,
    }),
  });
  await menu(page, company, "Deactivate");
  await page
    .getByRole("button", { name: "Confirm deactivate", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Deactivate dependent",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    company.getByRole("cell", { name: "Active", exact: true }),
  ).toBeVisible();
});

test("route menu exposes complete details and preserves plans through deactivation", async ({
  page,
  request,
}) => {
  const route = await createRoute(request, { name: "Action route" });
  await signIn(page, "vansales_test01");
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  await signOut(page);
  await signIn(page, "admin_test");
  await navigate(page, "Routes");
  const row = page.getByRole("row").filter({
    has: page.getByRole("cell", { name: "Action route", exact: true }),
  });
  await menu(page, row, "View");
  await expect(page.getByRole("dialog")).toContainText("Raja Variety");
  await expect(page.getByRole("dialog").locator("input,select")).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await toggle(page, row, "Deactivate");
  await page.reload();
  await expect(
    row.getByRole("cell", { name: "Inactive", exact: true }),
  ).toBeVisible();
  await toggle(page, row, "Activate");
  const routes = await (await page.request.get("/api/admin/routes")).json();
  expect(routes.find((item) => item.id === route.id).customer_count).toBe(2);
});

test("Journey Plan listing provides read-only view, safe editing and status menus", async ({
  page,
  request,
}) => {
  await createPlan(request, { name: "Action assignment" });
  await signIn(page, "admin_test");
  await navigate(page, "Daily Plans");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
  ).toBe(false);
  const row = page.getByRole("row").filter({
    has: page.getByRole("heading", {
      name: "Action assignment",
      exact: true,
    }),
  });
  await menu(page, row, "View");
  await expect(page.getByRole("dialog")).toContainText("Raja Variety");
  await expect(page.getByRole("dialog").locator("input,select")).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await menu(page, row, "Edit");
  await page
    .getByRole("dialog")
    .getByLabel("Plan name", { exact: true })
    .fill("Assignment renamed");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const updated = page.getByRole("row").filter({
    has: page.getByRole("heading", {
      name: "Assignment renamed",
      exact: true,
    }),
  });
  await expect(updated).toContainText("5 customers");
  await menu(page, updated, "Deactivate");
  await page
    .getByRole("button", { name: "Confirm deactivate", exact: true })
    .click();
  await expect(updated).toContainText("Inactive (draft)");
  await menu(page, updated, "Activate");
  await page
    .getByRole("button", { name: "Confirm activate", exact: true })
    .click();
  await expect(
    updated.getByRole("cell", { name: "Active", exact: true }),
  ).toBeVisible();
});
