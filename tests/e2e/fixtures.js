import { test as base, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

export const test = base.extend({
  resetBusinessData: [
    async ({}, use) => {
      const db = new DatabaseSync("data/e2e.sqlite");
      db.exec(
        "PRAGMA foreign_keys=ON; DELETE FROM operations; DELETE FROM orders; DELETE FROM stops; DELETE FROM plans; DELETE FROM route_customers; DELETE FROM route_templates; DELETE FROM sessions; DELETE FROM customers WHERE id>10; DELETE FROM users WHERE id>3; DELETE FROM masters WHERE id>5; UPDATE customers SET latitude=NULL,longitude=NULL WHERE id<=10;",
      );
      db.close();
      await use();
    },
    { auto: true },
  ],
});
export const mutationHeaders = { "X-Journey-Request": "1" };
export async function signIn(page, username = "vansales_test01") {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill("JourneyDemo!2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}
export async function navigate(page, label) {
  const toggle = page.getByRole("button", {
    name: "Toggle navigation",
    exact: true,
  });
  if (
    (await toggle.isVisible()) &&
    (await toggle.getAttribute("aria-expanded")) !== "true"
  )
    await toggle.click();
  await page
    .getByRole("navigation", { name: "Administration modules" })
    .getByRole("button", { name: label, exact: true })
    .click();
}
export async function signOut(page) {
  const toggle = page.getByRole("button", {
    name: "Toggle navigation",
    exact: true,
  });
  if (
    (await toggle.isVisible()) &&
    (await toggle.getAttribute("aria-expanded")) !== "true"
  )
    await toggle.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
}
export async function createPlan(request, overrides = {}) {
  const login = await request.post("/api/login", {
    headers: mutationHeaders,
    data: { username: "admin_test", password: "JourneyDemo!2026" },
  });
  expect(login.ok()).toBeTruthy();
  const user = await login.json();
  const result = await request.post("/api/plans", {
    headers: mutationHeaders,
    data: {
      name: `Route ${randomUUID().slice(0, 8)}`,
      date: user.date,
      userId: 2,
      customerIds: [1, 2, 3, 4, 5],
      activate: true,
      ...overrides,
    },
  });
  expect(result.status()).toBe(201);
  return { ...(await result.json()), date: user.date };
}
export async function createRoute(request, overrides = {}) {
  const login = await request.post("/api/login", {
    headers: mutationHeaders,
    data: { username: "admin_test", password: "JourneyDemo!2026" },
  });
  expect(login.ok()).toBeTruthy();
  const user = await login.json();
  const result = await request.post("/api/admin/routes", {
    headers: mutationHeaders,
    data: {
      name: `Durgapur ${randomUUID().slice(0, 8)}`,
      code: `R-${randomUUID().slice(0, 8)}`,
      company_id: 1,
      warehouse_id: 2,
      vehicle_id: 3,
      role_id: 5,
      user_id: 2,
      valid_from: user.date,
      valid_to: user.date,
      frequency: "daily",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      start_time: "09:00",
      active: true,
      version: 0,
      customers: [
        { customer_id: 1, duration: 30, priority: "high" },
        { customer_id: 2, duration: 20, priority: "normal" },
      ],
      ...overrides,
    },
  });
  expect(result.status()).toBe(201);
  return { ...(await result.json()), date: user.date };
}
