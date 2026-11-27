import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  signIn,
  createPlan,
  mutationHeaders,
  navigate,
} from "./fixtures.js";

test("TS-001 admin creates, schedules and activates a five-customer plan", async ({
  page,
}) => {
  await signIn(page, "admin_test");
  await navigate(page, "Daily Plans");
  const name = `Morning ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Plan name").fill(name);
  await page.getByLabel("Van sales user").selectOption("2");
  const checkboxes = page.locator('.customer-picker input[type="checkbox"]');
  for (let i = 0; i < 5; i++) await checkboxes.nth(i).check();
  await page
    .getByRole("button", { name: "Save Journey Plan", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Journey Plan saved");
  const card = page
    .locator(".plan-card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(card).toContainText("5 customers");
  await expect(card).toContainText("Active");
  await page.screenshot({
    path: `test-results/admin-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("TS-002/003/004 assigned visits and customer details are readable", async ({
  page,
  request,
}) => {
  const plan = await createPlan(request);
  await signIn(page);
  const cards = page
    .locator(".customer-card")
    .filter({ has: page.locator(".card-bottom", { hasText: `Route ` }) });
  await expect(cards.first()).toBeVisible();
  const card = page
    .locator(".customer-card")
    .filter({ hasText: "Raja Variety" })
    .last();
  await card.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Market Road");
  await expect(page.getByRole("link", { name: "8017518290" })).toBeVisible();
  await page.screenshot({
    path: `test-results/details-${test.info().project.name}.png`,
  });
  expect(plan.id).toBeGreaterThan(0);
});

test("TS-005 visit completion, notes and sales order persist after reload", async ({
  page,
  request,
}) => {
  await createPlan(request);
  await signIn(page);
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .last()
    .click();
  await page.getByLabel("Visit status").selectOption("visited");
  const note = `Shelf checked ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Visit notes").fill(note);
  await page.getByLabel("Include sales order").check();
  await page.getByLabel("Item description").fill("Tea carton");
  await page.getByLabel("Quantity", { exact: true }).fill("3");
  await page.getByLabel("Unit price (INR)").fill("19.95");
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sync visits", exact: true }),
  ).toBeEnabled();
  await page.reload();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .last()
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(note);
  await expect(page.getByRole("dialog")).toContainText("Tea carton");
  await expect(page.getByRole("dialog")).toContainText("59.85");
});

test("TS-006/007 empty assignment and future plan visibility", async ({
  page,
  request,
}) => {
  const login = await request.post("/api/login", {
    headers: mutationHeaders,
    data: { username: "admin_test", password: "JourneyDemo!2026" },
  });
  const { date } = await login.json();
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const name = `Future ${randomUUID()}`;
  await createPlan(request, {
    name,
    date: next.toISOString().slice(0, 10),
    userId: 3,
  });
  await signIn(page, "vansales_test02");
  // Other projects may already have created today's empty plan; either way no customer can leak from tomorrow.
  await expect(page.locator(".customer-card")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(name);
  await createPlan(request, { customerIds: [], userId: 3 });
  await page.getByRole("button", { name: "Sync visits", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No customers in your plan" }),
  ).toBeVisible();
});

test("TS-008/010 responsive layout and 44px touch controls", async ({
  page,
  request,
}) => {
  await createPlan(request);
  await signIn(page);
  await expect(page.locator(".customer-card").first()).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow at ${width}px`).toBeFalsy();
    const small = await page.locator("button:visible").evaluateAll((buttons) =>
      buttons
        .filter((button) => {
          const r = button.getBoundingClientRect();
          return r.width < 44 || r.height < 44;
        })
        .map((button) => button.textContent),
    );
    expect(small, `small buttons at ${width}px`).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: `test-results/mobile-${test.info().project.name}.png`,
  });
});

test("sales role cannot access administration API or other user visits", async ({
  page,
  request,
}) => {
  await createPlan(request);
  await signIn(page, "vansales_test02");
  expect((await page.request.get("/api/admin/data")).status()).toBe(403);
  expect(
    (
      await page.request.post("/api/plans", {
        headers: mutationHeaders,
        data: {},
      })
    ).status(),
  ).toBe(403);
  await expect(
    page.getByRole("heading", { name: "Create Journey Plan" }),
  ).toHaveCount(0);
  await expect(page.locator(".customer-card")).toHaveCount(0);
});

test("offline visit survives reload and syncs exactly once after reconnection", async ({
  page,
  request,
  context,
}) => {
  await createPlan(request);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Dutta Variety", exact: true }),
      })
      .last(),
  ).toBeVisible();
  // Wait for the real service worker, so offline reload exercises the installed application shell.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Dutta Variety", exact: true }),
      })
      .last(),
  ).toBeVisible();
  await context.setOffline(true);
  await expect(
    page.getByRole("button", { name: "Map view", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Dutta Variety", exact: true }),
    })
    .last()
    .click();
  await page.getByLabel("Visit status").selectOption("visited");
  const note = `Offline note ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Visit notes").fill(note);
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(
    page.getByText("1 action pending sync.", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Dutta Variety", exact: true }),
    })
    .last()
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(note);
  await page.getByRole("button", { name: "Close customer details" }).click();
  await context.setOffline(false);
  await expect(
    page.getByText("1 action pending sync.", { exact: false }),
  ).toHaveCount(0);
  await page.reload();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Dutta Variety", exact: true }),
    })
    .last()
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(note);
});

test("invalid login shows a useful error", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("admin_test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Username or password is incorrect",
  );
});

test("a visit saved during a slow sync remains saved after the response arrives", async ({
  page,
  request,
}) => {
  await createPlan(request);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/today", async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByRole("button", { name: "Sync visits", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Syncing…", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await page.getByLabel("Visit notes").fill("Saved while network was slow");
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  release();
  await expect(
    page.getByRole("button", { name: "Sync visits", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByText("1 action pending sync.", { exact: false }),
  ).toHaveCount(0);
  await page.unroute("**/api/today");
  await page.reload();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(
    "Saved while network was slow",
  );
});

test("conflicting offline changes remain available for recovery", async ({
  page,
  request,
  context,
}) => {
  await createPlan(request);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  const snapshot = await (await page.request.get("/api/today")).json();
  const stop = snapshot.stops[0];
  const otherDevice = await page.request.post(`/api/stops/${stop.id}/actions`, {
    headers: mutationHeaders,
    data: {
      operationId: randomUUID(),
      version: 0,
      status: "visited",
      notes: "Other device",
    },
  });
  expect(otherDevice.ok()).toBeTruthy();
  await context.setOffline(true);
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: `${stop.name}`, exact: true }),
    })
    .click();
  await page.getByLabel("Visit notes").fill("Keep this offline note");
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await context.setOffline(false);
  await expect(page.getByRole("alert")).toContainText(
    "changed on another device",
  );
  await expect(
    page.getByRole("button", { name: "Export pending work" }),
  ).toBeVisible();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: `${stop.name}`, exact: true }),
    })
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(
    "Keep this offline note",
  );
});

test("a conflicted visit does not block independent work or fresh customer data", async ({
  page,
  request,
  context,
}) => {
  await createPlan(request);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  const snapshot = await (await page.request.get("/api/today")).json();
  for (const stop of [snapshot.stops[0], snapshot.stops[2]]) {
    const response = await page.request.post(`/api/stops/${stop.id}/actions`, {
      headers: mutationHeaders,
      data: {
        operationId: randomUUID(),
        version: 0,
        status: "visited",
        notes: "Updated on another device",
      },
    });
    expect(response.ok()).toBeTruthy();
  }
  await context.setOffline(true);
  for (const [name, notes] of [
    ["Raja Variety", "First offline edit"],
    ["Raja Variety", "Second offline edit"],
    ["Dutta Variety", "Independent visit"],
  ]) {
    await page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: `${name}`, exact: true }),
      })
      .click();
    await page.getByLabel("Visit notes").fill(notes);
    await page.getByLabel("Visit status").selectOption("visited");
    await page.getByRole("button", { name: "Save visit", exact: true }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
  }
  await context.setOffline(false);
  await expect(page.getByRole("alert")).toContainText(
    "changed on another device",
  );
  await expect(
    page.getByText("2 actions pending sync.", { exact: false }),
  ).toBeVisible();
  const server = await (await page.request.get("/api/today")).json();
  expect(server.stops.find((stop) => stop.name === "Dutta Variety").notes).toBe(
    "Independent visit",
  );
  expect(server.stops.find((stop) => stop.name === "Raja Variety").notes).toBe(
    "Updated on another device",
  );
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Puja Electronics", exact: true }),
    })
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(
    "Updated on another device",
  );
  await page.getByRole("button", { name: "Close customer details" }).click();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue(
    "Second offline edit",
  );
});

test("background refresh cannot silently overwrite a newer edit from an open visit form", async ({
  page,
  request,
  context,
}) => {
  await createPlan(request);
  await signIn(page);
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await page.getByLabel("Visit notes").fill("My unsaved draft");
  const snapshot = await (await page.request.get("/api/today")).json();
  const stop = snapshot.stops[0];
  expect(
    (
      await page.request.post(`/api/stops/${stop.id}/actions`, {
        headers: mutationHeaders,
        data: {
          operationId: randomUUID(),
          version: 0,
          status: "visited",
          notes: "Newer server notes",
        },
      })
    ).ok(),
  ).toBeTruthy();
  await context.setOffline(true);
  await expect(
    page.getByText("Offline · saved on device", { exact: true }),
  ).toBeVisible();
  const refreshed = page.waitForResponse(
    (response) => response.url().endsWith("/api/today") && response.ok(),
  );
  await context.setOffline(false);
  await refreshed;
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      })
      .locator(".status"),
  ).toHaveText("Visited");
  await expect(page.getByLabel("Visit notes")).toHaveValue("My unsaved draft");
  await page.getByRole("button", { name: "Save visit", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "changed on another device",
  );
  const server = await (await page.request.get("/api/today")).json();
  expect(server.stops[0].notes).toBe("Newer server notes");
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await expect(page.getByLabel("Visit notes")).toHaveValue("My unsaved draft");
});

test("login, customer list, and visit dialog pass automated accessibility checks", async ({
  page,
  request,
}) => {
  await page.goto("/");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await createPlan(request);
  await signIn(page);
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test("3G journey and customer detail performance observations", async ({
  page,
  request,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "CDP network shaping is Chromium-specific",
  );
  await createPlan(request);
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("vansales_test01");
  await page.getByLabel("Password", { exact: true }).fill("JourneyDemo!2026");
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 400,
    downloadThroughput: 750000 / 8,
    uploadThroughput: 250000 / 8,
  });
  const started = performance.now();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page
      .getByRole("button")
      .filter({
        has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
      }),
  ).toBeVisible();
  const journeyMs = performance.now() - started;
  const detailStarted = performance.now();
  await page
    .getByRole("button")
    .filter({
      has: page.getByRole("heading", { name: "Raja Variety", exact: true }),
    })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const detailMs = performance.now() - detailStarted;
  const metrics = {
    profile:
      "750 kbps download / 250 kbps upload / 400 ms latency; warm application shell; five customers",
    journeyMs,
    detailMs,
  };
  console.log("PERFORMANCE", JSON.stringify(metrics));
  await testInfo.attach("performance.json", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
  expect(journeyMs).toBeLessThan(2000);
  expect(detailMs).toBeLessThan(1000);
});
