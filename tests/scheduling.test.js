import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";
import { migrateModules } from "../server/modules/schema.js";

let app, date, admin, sales;
const headers = { "x-journey-request": "1" };
const call = (method, url, token, payload) =>
  app.inject({
    method,
    url,
    headers,
    cookies: { journey_session: token },
    ...(payload ? { payload } : {}),
  });
async function login(username) {
  const response = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload: { username, password: "JourneyDemo!2026" },
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.cookies[0].value;
}
beforeEach(async () => {
  date = "2026-11-26";
  app = await createApp({
    databaseUrl: "",
    dbPath: ":memory:",
    today: () => date,
    serveStatic: false,
  });
  admin = await login("admin_test");
  sales = await login("vansales_test01");
});
afterEach(async () => app.close());
const route = (overrides = {}) => ({
  name: "Mixed visits",
  code: "MIXED-1",
  company_id: 1,
  warehouse_id: 2,
  vehicle_id: 3,
  role_id: 5,
  user_id: 2,
  valid_from: "2026-11-01",
  valid_to: "2028-12-31",
  frequency: "daily",
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start_time: "09:00",
  active: true,
  version: 0,
  customers: [{ customer_id: 1, duration: 30, priority: "normal" }],
  ...overrides,
});
async function create(overrides = {}) {
  const response = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route(overrides),
  );
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
const today = async () => {
  const response = await call("GET", "/api/today", sales);
  assert.equal(response.statusCode, 200, response.body);
  return response.json();
};

test("one route generates only today's daily, weekly and monthly customers with compact times", async () => {
  await create({
    customers: [
      { customer_id: 1, duration: 30, priority: "normal", frequency: "daily" },
      {
        customer_id: 2,
        duration: 30,
        priority: "normal",
        frequency: "weekly",
        weekdays: [1, 3, 5],
      },
      {
        customer_id: 3,
        duration: 30,
        priority: "normal",
        frequency: "monthly",
        month_dates: [26, 31],
      },
      {
        customer_id: 4,
        duration: 30,
        priority: "normal",
        frequency: "monthly",
        month_dates: [27],
      },
      {
        customer_id: 5,
        duration: 30,
        priority: "normal",
        frequency: "weekly",
        weekdays: [4],
      },
    ],
  });
  const first = await today();
  assert.deepEqual(
    first.stops.map((stop) => stop.customer_id),
    [1, 3, 5],
  );
  assert.deepEqual(
    first.stops.map((stop) => stop.scheduled_time),
    ["09:00", "09:30", "10:00"],
  );
  date = "2026-11-27";
  const second = await today();
  assert.deepEqual(
    second.stops.map((stop) => stop.customer_id),
    [1, 2, 4],
  );
  assert.ok(second.stops.every((stop) => stop.plan_id !== first.plans[0].id));
  date = "2026-11-28";
  assert.deepEqual(
    (await today()).stops.map((stop) => stop.customer_id),
    [1],
  );
  date = "2026-12-31";
  assert.deepEqual(
    (await today()).stops.map((stop) => stop.customer_id),
    [1, 3, 5],
  );
});
test("route location is validated and returned with the saved route", async () => {
  const id = await create({
    country: "India",
    state: "West Bengal",
    city: "Durgapur",
  });
  const saved = (await call("GET", "/api/admin/routes", admin))
    .json()
    .find((route) => route.id === id);
  assert.equal(saved.country, "India");
  assert.equal(saved.state, "West Bengal");
  assert.equal(saved.city, "Durgapur");
  const invalid = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({ code: "BAD-LOCATION", country: "x".repeat(101) }),
  );
  assert.equal(invalid.statusCode, 400);
});
test("monthly 29th and 31st skip missing dates without rolling forward", async () => {
  await create({ frequency: "monthly", month_dates: [29, 31] });
  for (const value of ["2027-02-28", "2027-03-01", "2027-04-30"]) {
    date = value;
    assert.equal((await today()).plans.length, 0, value);
  }
  date = "2028-02-29";
  assert.equal((await today()).stops.length, 1);
  date = "2027-01-31";
  assert.equal((await today()).stops.length, 1);
});
test("inactive routes and dates outside inclusive route validity never generate assignments", async () => {
  const id = await create({ valid_from: "2026-11-26", valid_to: "2026-11-27" });
  date = "2026-11-25";
  assert.equal((await today()).plans.length, 0);
  date = "2026-11-26";
  assert.equal((await today()).plans.length, 1);
  date = "2026-11-27";
  assert.equal((await today()).plans.length, 1);
  date = "2026-11-28";
  assert.equal((await today()).plans.length, 0);
  await call("POST", `/api/admin/records/routes/${id}/status`, admin, {
    active: false,
  });
  date = "2026-11-27";
  assert.equal((await today()).plans.length, 0);
  assert.equal(
    (await today()).plans.length,
    0,
    "A second refresh must not reactivate a no-occurrence preview",
  );
});
test("concurrent refreshes cannot duplicate a route/day plan or customer visit", async () => {
  await create();
  const results = await Promise.all(Array.from({ length: 4 }, () => today()));
  assert.ok(results.every((result) => result.stops.length === 1));
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM plans").get()).n,
    1,
  );
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM stops").get()).n,
    1,
  );
});
test("invalid customer recurrences and duplicate selections fail atomically", async () => {
  for (const patch of [
    { frequency: "fortnightly" },
    { frequency: "weekly", weekdays: [] },
    { frequency: "weekly", weekdays: [1, 1] },
    { frequency: "monthly", month_dates: [] },
    { frequency: "monthly", month_dates: [0] },
    { frequency: "monthly", month_dates: [32] },
  ]) {
    const response = await call(
      "POST",
      "/api/admin/routes",
      admin,
      route({
        customers: [
          { customer_id: 1, duration: 30, priority: "normal", ...patch },
        ],
      }),
    );
    assert.equal(response.statusCode, 400, response.body);
  }
  const response = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({
      customers: [
        { customer_id: 1, duration: 30, priority: "normal" },
        { customer_id: 1, duration: 30, priority: "normal" },
      ],
    }),
  );
  assert.equal(response.statusCode, 400);
  assert.equal(
    (
      await app.db
        .prepare("SELECT count(*)::int AS n FROM route_templates")
        .get()
    ).n,
    0,
  );
});
test("overlap validation checks monthly occurrences beyond the first week and permits disjoint dates", async () => {
  await create({
    valid_from: "2027-01-01",
    valid_to: "2027-01-31",
    frequency: "monthly",
    month_dates: [15],
  });
  const overlap = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({
      code: "WEEKLY-2",
      valid_from: "2027-01-01",
      valid_to: "2027-01-31",
      frequency: "weekly",
      weekdays: [5],
      start_time: "09:15",
    }),
  );
  assert.equal(overlap.statusCode, 409, overlap.body);
  await create({
    code: "DISJOINT",
    valid_from: "2027-01-01",
    valid_to: "2027-01-31",
    frequency: "monthly",
    month_dates: [1],
  });
});
test("daily duration checks consider only co-occurring visits, not the sum of disjoint monthly visits", async () => {
  await create({
    customers: [
      {
        customer_id: 1,
        duration: 480,
        priority: "normal",
        frequency: "monthly",
        month_dates: [1],
      },
      {
        customer_id: 2,
        duration: 480,
        priority: "normal",
        frequency: "monthly",
        month_dates: [15],
      },
    ],
  });
});
test("schedule edits round-trip and future previews refresh when they become today's assignment", async () => {
  const id = await create();
  await today();
  await call("GET", "/api/admin/progress?date=2026-11-27", admin);
  const update = await call(
    "POST",
    `/api/admin/routes/${id}`,
    admin,
    route({
      customers: [
        {
          customer_id: 2,
          duration: 20,
          priority: "high",
          frequency: "monthly",
          month_dates: [27],
        },
      ],
    }),
  );
  assert.equal(update.statusCode, 200, update.body);
  const saved = (await call("GET", "/api/admin/routes", admin)).json()[0];
  assert.deepEqual(saved.customers[0].month_dates, [27]);
  assert.equal(saved.customers[0].frequency, "monthly");
  date = "2026-11-27";
  assert.deepEqual(
    (await today()).stops.map((stop) => stop.customer_id),
    [2],
  );
  await call("POST", `/api/admin/records/routes/${id}/status`, admin, {
    active: false,
  });
  assert.equal(
    (
      await call("POST", `/api/admin/records/routes/${id}/status`, admin, {
        active: true,
      })
    ).statusCode,
    200,
  );
});

test("a stale future preview is removed if its revised monthly schedule is not due", async () => {
  const id = await create();
  await call("GET", "/api/admin/progress?date=2026-11-27", admin);
  const update = await call(
    "POST",
    `/api/admin/routes/${id}`,
    admin,
    route({ frequency: "monthly", month_dates: [28] }),
  );
  assert.equal(update.statusCode, 200, update.body);
  date = "2026-11-27";
  assert.equal((await today()).plans.length, 0);
  assert.equal(
    (await today()).plans.length,
    0,
    "A second refresh must not reactivate a no-occurrence preview",
  );
  date = "2026-11-28";
  assert.equal((await today()).stops.length, 1);
});

test("migration marks legacy future previews for schedule refresh without changing current visits", async () => {
  const id = await create();
  const current = await today();
  await call("GET", "/api/admin/progress?date=2026-11-27", admin);
  await app.db.prepare("UPDATE plans SET generated_on=NULL").run();
  await migrateModules(app.db, date);
  assert.equal(
    (
      await app.db
        .prepare("SELECT generated_on FROM plans WHERE id=?")
        .get(current.plans[0].id)
    ).generated_on,
    null,
  );
  const update = await call(
    "POST",
    `/api/admin/routes/${id}`,
    admin,
    route({ frequency: "monthly", month_dates: [28] }),
  );
  assert.equal(update.statusCode, 200, update.body);
  date = "2026-11-27";
  assert.equal((await today()).plans.length, 0);
  assert.equal((await today()).plans.length, 0);
});
