import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";
import {
  buildVisitTimeline,
  normalizeVisitTimes,
} from "../shared/visit-schedule.js";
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
  const result = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload: { username, password: "JourneyDemo!2026" },
  });
  assert.equal(result.statusCode, 200, result.body);
  return result.cookies[0].value;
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
  const result = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route(overrides),
  );
  assert.equal(result.statusCode, 201, result.body);
  return result.json().id;
}
async function today() {
  const result = await call("GET", "/api/today", sales);
  assert.equal(result.statusCode, 200, result.body);
  return result.json();
}

test("per-weekday and per-month-date custom timing persists and drives real generated plans", async () => {
  const id = await create({
    customers: [
      { customer_id: 1, duration: 30, priority: "normal", frequency: "daily" },
      {
        customer_id: 2,
        duration: 30,
        priority: "normal",
        frequency: "weekly",
        weekdays: [1, 3],
        visit_times: { 1: "11:00", 3: "12:00" },
      },
      {
        customer_id: 3,
        duration: 30,
        priority: "high",
        frequency: "monthly",
        month_dates: [26, 31],
        visit_times: { 26: "14:00", 31: "15:00" },
      },
    ],
  });
  const saved = (await call("GET", "/api/admin/routes", admin))
    .json()
    .find((route) => route.id === id);
  assert.deepEqual(saved.customers[1].visit_times, { 1: "11:00", 3: "12:00" });
  for (const [value, expected] of [
    ["2026-11-30", ["09:00", "11:00"]],
    ["2026-12-02", ["09:00", "12:00"]],
    ["2026-12-26", ["09:00", "14:00"]],
    ["2026-12-31", ["09:00", "15:00"]],
  ]) {
    date = value;
    assert.deepEqual(
      (await today()).stops.map((stop) => stop.scheduled_time),
      expected,
    );
  }
  date = "2027-02-28";
  assert.equal((await today()).stops.length, 1);
});

test("cross-frequency conflicts beyond the preview day reject the complete route atomically", async () => {
  const response = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({
      customers: [
        {
          customer_id: 1,
          duration: 30,
          priority: "normal",
          frequency: "daily",
        },
        {
          customer_id: 2,
          duration: 60,
          priority: "normal",
          frequency: "weekly",
          weekdays: [1],
          visit_times: { 1: "10:00" },
        },
        {
          customer_id: 3,
          duration: 30,
          priority: "normal",
          frequency: "monthly",
          month_dates: [30],
          visit_times: { 30: "10:30" },
        },
      ],
    }),
  );
  assert.equal(response.statusCode, 400, response.body);
  assert.match(response.json().message, /overlap.*2026-11-30/);
  assert.equal(
    (
      await app.db
        .prepare("SELECT count(*)::int AS n FROM route_templates")
        .get()
    ).n,
    0,
  );
});

test("timing validation permits a peer route in a real gap and rejects intersecting visits", async () => {
  await create({
    code: "GAP-A",
    customers: [
      { customer_id: 1, duration: 30, priority: "normal", frequency: "daily" },
      {
        customer_id: 2,
        duration: 30,
        priority: "normal",
        frequency: "daily",
        visit_times: { daily: "14:00" },
      },
    ],
  });
  await create({
    code: "GAP-B",
    start_time: "11:00",
    customers: [
      { customer_id: 3, duration: 30, priority: "normal", frequency: "daily" },
    ],
  });
  const response = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({
      code: "GAP-C",
      start_time: "14:15",
      customers: [
        {
          customer_id: 4,
          duration: 30,
          priority: "normal",
          frequency: "daily",
        },
      ],
    }),
  );
  assert.equal(response.statusCode, 409, response.body);
});

test("invalid timing maps and visits extending past midnight are rejected", async () => {
  for (const times of [
    null,
    [],
    { daily: "24:00" },
    { daily: "9:00" },
    { daily: 900 },
    { 1: "10:00" },
    { daily: "23:59" },
  ]) {
    const response = await call(
      "POST",
      "/api/admin/routes",
      admin,
      route({
        customers: [
          {
            customer_id: 1,
            duration: 30,
            priority: "normal",
            frequency: "daily",
            visit_times: times,
          },
        ],
      }),
    );
    assert.equal(response.statusCode, 400, response.body);
  }
  const extra = await call(
    "POST",
    "/api/admin/routes",
    admin,
    route({
      customers: [
        {
          customer_id: 1,
          duration: 30,
          priority: "normal",
          frequency: "weekly",
          weekdays: [1],
          visit_times: { 3: "11:00" },
        },
      ],
    }),
  );
  assert.equal(extra.statusCode, 400, extra.body);
});

test("reactivating a route retains stored custom timing", async () => {
  const id = await create({
    active: false,
    customers: [
      {
        customer_id: 1,
        duration: 30,
        priority: "normal",
        frequency: "daily",
        visit_times: { daily: "11:00" },
      },
    ],
  });
  const response = await call(
    "POST",
    `/api/admin/records/routes/${id}/status`,
    admin,
    { active: true },
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.equal((await today()).stops[0].scheduled_time, "11:00");
});

test("custom times keep sequential defaults and detect overlaps only when occurrences coincide", () => {
  const stops = [
    {
      customer_id: 1,
      frequency: "daily",
      weekdays: [],
      month_dates: [],
      duration: 30,
    },
    {
      customer_id: 2,
      frequency: "weekly",
      weekdays: [1, 3],
      month_dates: [],
      duration: 30,
      visit_times: { 1: "11:00", 3: "12:00" },
    },
  ];
  assert.deepEqual(
    buildVisitTimeline(stops, "2026-11-30", "09:00").visits.map(
      (stop) => stop.time,
    ),
    ["09:00", "11:00"],
  );
  assert.equal(
    buildVisitTimeline(stops, "2026-12-02", "09:00").finishMinute,
    750,
  );
  assert.equal(
    buildVisitTimeline(
      [{ ...stops[0], visit_times: { daily: "08:59" } }],
      "2026-11-30",
      "09:00",
    ).errors.length,
    1,
  );
  assert.equal(
    buildVisitTimeline(
      [{ ...stops[0], duration: 60, visit_times: { daily: "23:30" } }],
      "2026-11-30",
      "09:00",
    ).errors.length,
    1,
  );
  assert.deepEqual(normalizeVisitTimes(undefined, stops[0]), {});
  assert.throws(() => normalizeVisitTimes({ "01": "10:00" }, stops[1]));
});
