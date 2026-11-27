import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app.js";
let app, admin, sales;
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
  app = await createApp({
    databaseUrl: "",
    dbPath: ":memory:",
    today: () => "2026-11-26",
    serveStatic: false,
  });
  admin = await login("admin_test");
  sales = await login("vansales_test01");
});
afterEach(async () => app.close());
async function plan(
  date = "2026-11-26",
  userId = 2,
  customerIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
) {
  const response = await call("POST", "/api/plans", admin, {
    name: `Progress ${date}`,
    date,
    userId,
    customerIds,
    activate: true,
  });
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
async function sample() {
  const id = await plan();
  const stops = await app.db
    .prepare("SELECT * FROM stops WHERE plan_id=? ORDER BY position")
    .all(id);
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
  for (let i = 0; i < stops.length; i++)
    await app.db
      .prepare(
        "UPDATE stops SET status=?,visit_frequency=?,updated_at=?,notes=? WHERE id=?",
      )
      .run(
        outcomes[i],
        ["Daily - every day", "Weekly - Mon, Thu", "Monthly - dates 26"][i % 3],
        "2026-11-26T09:00:00Z",
        `Notes ${i}`,
        stops[i].id,
      );
  await app.db
    .prepare(
      "INSERT INTO orders(stop_id,description,quantity,unit_price_cents,created_at) VALUES(?,?,?,?,?)",
    )
    .run(stops[0].id, "Synthetic item A", 2, 200000, "2026-11-26T09:00:00Z");
  await app.db
    .prepare(
      "INSERT INTO orders(stop_id,description,quantity,unit_price_cents,created_at) VALUES(?,?,?,?,?)",
    )
    .run(stops[0].id, "Synthetic item B", 3, 150000, "2026-11-26T09:00:00Z");
  return { id, stops };
}
async function report(query = "") {
  const response = await call(
    "GET",
    `/api/admin/progress${query ? `?${query}` : ""}`,
    admin,
  );
  assert.equal(response.statusCode, 200, response.body);
  return response.json();
}
test("progress sample counts zero sales as completed, excludes pending/missed and never multiplies sales by order joins", async () => {
  const { stops } = await sample();
  const result = await report();
  assert.deepEqual(result.summary, {
    total: 10,
    visited: 5,
    pending: 2,
    missed: 1,
    zero_sales: 2,
    sales_cents: 850000,
    completed: 7,
    completion_percent: 70,
  });
  const first = result.stops.find((stop) => stop.id === stops[0].id);
  assert.equal(first.orders.length, 2);
  assert.equal(first.sales_cents, 850000);
  assert.equal(first.orders[0].description, "Synthetic item A");
  assert.equal(first.notes, "Notes 0");
  assert.equal(first.updated_at, "2026-11-26T09:00:00Z");
  assert.equal(result.plans[0].total, 10);
});
test("inclusive date ranges monitor every employee and retain historical notes after customer/user deactivation", async () => {
  await sample();
  await plan("2026-11-27", 3, [1, 2]);
  await app.db.prepare("UPDATE users SET active=0 WHERE id=2").run();
  await app.db.prepare("UPDATE customers SET active=0 WHERE id=1").run();
  const result = await report("fromDate=2026-11-26&toDate=2026-11-27");
  assert.equal(result.stops.length, 12);
  assert.equal(result.summary.completed, 7);
  assert.equal(new Set(result.stops.map((stop) => stop.assignee)).size, 2);
  assert.equal(result.planOptions.length, 2);
  assert.equal((await report("date=2026-11-25")).summary.total, 0);
  assert.equal(
    (await report("fromDate=2026-11-26&toDate=2026-11-27&userId=3")).summary
      .total,
    2,
  );
});
test("customer name/code, frequency, plan and outcome filters share summaries and literal SQL-safe search", async () => {
  const { id, stops } = await sample();
  await plan("2026-11-27", 3, [1, 2]);
  const all = await report();
  const customer = all.stops[0];
  const name = await report(
    `search=${encodeURIComponent(customer.name.toUpperCase())}`,
  );
  assert.equal(name.summary.total, 1);
  assert.equal(
    (await report(`search=${encodeURIComponent(customer.code)}`)).summary.total,
    1,
  );
  assert.equal((await report("search=%25")).summary.total, 0);
  assert.equal((await report("search=%27%20OR%201%3D1--")).summary.total, 0);
  for (const frequency of ["daily", "weekly", "monthly"]) {
    const data = await report(`frequency=${frequency}`);
    assert.ok(data.stops.length);
    assert.ok(data.stops.every((stop) => stop.frequency === frequency));
    assert.equal(data.summary.total, data.stops.length);
    assert.equal(data.plans[0].total, data.stops.length);
  }
  const zero = await report("status=zero_sales");
  assert.equal(zero.summary.total, 2);
  assert.equal(zero.summary.completion_percent, 100);
  const missed = await report("status=missed");
  assert.equal(missed.summary.completed, 0);
  assert.equal(
    (await report(`fromDate=2026-11-26&toDate=2026-11-27&planId=${id}`)).stops
      .length,
    10,
  );
  await app.db
    .prepare("UPDATE stops SET unplanned=1 WHERE id=?")
    .run(stops[0].id);
  assert.equal((await report("status=unplanned")).summary.total, 1);
  const none = await report(
    "frequency=monthly&status=visited&search=NoSuchCustomer",
  );
  assert.equal(none.summary.completion_percent, 0);
  assert.equal(none.plans.length, 0);
  assert.equal(none.summary.sales_cents, 0);
});
test("route filter and archived route history remain available without exposing unrelated assignments", async () => {
  const response = await call("POST", "/api/admin/routes", admin, {
    name: "Historic route",
    code: "HIST",
    company_id: 1,
    warehouse_id: 2,
    vehicle_id: 3,
    role_id: 5,
    user_id: 2,
    valid_from: "2026-11-01",
    valid_to: "2026-12-31",
    frequency: "daily",
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    start_time: "09:00",
    active: false,
    version: 0,
    customers: [],
  });
  assert.equal(response.statusCode, 201, response.body);
  const routeId = response.json().id;
  const id = await plan();
  await app.db
    .prepare("UPDATE plans SET route_id=? WHERE id=?")
    .run(routeId, id);
  await app.db
    .prepare("UPDATE route_templates SET archived=1 WHERE id=?")
    .run(routeId);
  await plan("2026-11-26", 3, [1]);
  const result = await report(`routeId=${routeId}`);
  assert.equal(result.summary.total, 10);
  assert.ok(result.stops.every((stop) => stop.route_name === "Historic route"));
  assert.equal(
    result.planOptions.find((p) => p.route_id === routeId).route_code,
    "HIST",
  );
});
test("saved/synchronized visit appears on the next report refresh including notes, order and timestamp", async () => {
  await plan();
  const first = (await report()).stops[0];
  const response = await call("POST", `/api/stops/${first.id}/actions`, sales, {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "Saved in field",
    order: { description: "Demo stock", quantity: 2, unitPrice: "125.50" },
  });
  assert.equal(response.statusCode, 200, response.body);
  const next = await report();
  assert.equal(next.summary.visited, 1);
  assert.equal(next.summary.sales_cents, 25100);
  assert.equal(next.summary.completion_percent, 10);
  assert.equal(next.stops[0].notes, "Saved in field");
  assert.ok(next.stops[0].updated_at);
  assert.equal(next.stops[0].orders[0].quantity, 2);
});
test("report rejects invalid filters and denies sales users and unauthenticated callers", async () => {
  for (const q of [
    "fromDate=2026-02-30",
    "fromDate=2026-11-27&toDate=2026-11-26",
    "toDate=bad",
    "userId=-1",
    "routeId=1 OR 1=1",
    "planId=1.2",
    "frequency=fortnightly",
    "status=finished",
    "search=first&search=second",
    "frequency=daily&frequency=weekly",
    `search=${"x".repeat(151)}`,
  ]) {
    const response = await call(
      "GET",
      `/api/admin/progress?${encodeURI(q)}`,
      admin,
    );
    assert.equal(response.statusCode, 400, response.body);
  }
  assert.equal(
    (await call("GET", "/api/admin/progress", sales)).statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ method: "GET", url: "/api/admin/progress" }))
      .statusCode,
    401,
  );
});

test("large permitted order values aggregate without PostgreSQL integer overflow", async () => {
  await plan();
  const first = (await report()).stops[0];
  const response = await call("POST", `/api/stops/${first.id}/actions`, sales, {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "Large synthetic order",
    order: {
      description: "Bulk demonstration",
      quantity: 10000,
      unitPrice: "9999999.99",
    },
  });
  assert.equal(response.statusCode, 200, response.body);
  const result = await report();
  assert.equal(result.summary.sales_cents, 9999999990000);
  assert.equal(result.stops[0].sales_cents, 9999999990000);
});
