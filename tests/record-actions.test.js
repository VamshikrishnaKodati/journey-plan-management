import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app.js";

let app, admin, sales;
const headers = { "x-journey-request": "1" };
const call = (method, url, cookie, payload) =>
  app.inject({
    method,
    url,
    headers,
    cookies: { journey_session: cookie },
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
  app = await createApp({
    databaseUrl: "",
    dbPath: ":memory:",
    serveStatic: false,
    today: () => "2026-11-26",
  });
  admin = await login("admin_test");
  sales = await login("vansales_test01");
});
afterEach(async () => app.close());
async function plan() {
  const response = await call("POST", "/api/plans", admin, {
    name: "Action test",
    date: "2026-11-26",
    userId: 2,
    customerIds: [1, 2, 3, 4, 5],
    activate: true,
  });
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
const status = (kind, id, active, token = admin) =>
  call("POST", `/api/admin/records/${kind}/${id}/status`, token, { active });

test("record actions are administrator-only and reject invalid identifiers and statuses", async () => {
  assert.equal((await status("customers", 1, false, sales)).statusCode, 403);
  assert.equal(
    (await call("GET", "/api/admin/plans/1", sales)).statusCode,
    403,
  );
  assert.equal((await status("customers", "bad", false)).statusCode, 400);
  assert.equal(
    (await status("customers", "2147483648", false)).statusCode,
    400,
  );
  assert.equal(
    (await call("GET", "/api/admin/plans/bad", admin)).statusCode,
    400,
  );
  assert.equal((await status("customers", 1, "false")).statusCode, 400);
  assert.equal((await status("unknown", 1, false)).statusCode, 400);
  assert.equal((await status("customers", 999, false)).statusCode, 404);
});
test("customer status toggles preserve assigned visits, notes and orders", async () => {
  const id = await plan();
  const stop = (await call("GET", "/api/today", sales)).json().stops[0];
  const saved = await call("POST", `/api/stops/${stop.id}/actions`, sales, {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "Keep history",
    order: { description: "Tea", quantity: 2, unitPrice: "10.50" },
  });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.equal((await status("customers", 1, false)).statusCode, 200);
  const details = (await call("GET", `/api/admin/plans/${id}`, admin)).json();
  assert.equal(details.stops.length, 5);
  assert.equal(details.stops[0].notes, "Keep history");
  assert.equal(details.orders.length, 1);
  assert.equal((await status("customers", 1, true)).statusCode, 200);
});
test("master status enforces dependencies and supports all five master types", async () => {
  const blocked = await status("masters", 1, false);
  assert.equal(blocked.statusCode, 409);
  for (const kind of ["company", "warehouse", "vehicle", "role", "stockist"]) {
    const created = await call("POST", "/api/admin/masters", admin, {
      kind,
      name: `Unused ${kind}`,
      company_id: ["warehouse", "vehicle", "stockist"].includes(kind)
        ? 1
        : null,
      active: true,
    });
    assert.equal(created.statusCode, 201, created.body);
    const id = created.json().id;
    assert.equal((await status("masters", id, false)).statusCode, 200);
    assert.equal((await status("masters", id, true)).statusCode, 200);
  }
});
test("user deactivation prevents self-lockout and invalidates the target user's session", async () => {
  assert.equal((await status("users", 1, false)).statusCode, 400);
  assert.equal((await status("users", 2, false)).statusCode, 200);
  assert.equal((await call("GET", "/api/me", sales)).statusCode, 401);
  assert.equal((await status("users", 2, true)).statusCode, 200);
  await login("vansales_test01");
});
test("generated plans stay paused through refresh and parent-route deactivation preserves history", async () => {
  const result = await call("POST", "/api/admin/routes", admin, {
    name: "Action route",
    code: "ACT-01",
    company_id: 1,
    warehouse_id: 2,
    vehicle_id: 3,
    role_id: 5,
    user_id: 2,
    valid_from: "2026-11-26",
    valid_to: "2026-12-31",
    active: true,
    frequency: "daily",
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    start_time: "09:00",
    version: 0,
    customers: [{ customer_id: 1, duration: 30, priority: "normal" }],
  });
  assert.equal(result.statusCode, 201, result.body);
  const route = result.json().id;
  const snapshot = (await call("GET", "/api/today", sales)).json();
  const id = snapshot.plans[0].id;
  assert.equal((await status("plans", id, false)).statusCode, 200);
  assert.equal((await call("GET", "/api/today", sales)).json().plans.length, 0);
  assert.equal((await status("plans", id, true)).statusCode, 200);
  assert.equal((await call("GET", "/api/today", sales)).json().plans.length, 1);
  assert.equal((await status("routes", route, false)).statusCode, 200);
  assert.equal(
    (await call("GET", `/api/admin/plans/${id}`, admin)).json().stops.length,
    1,
  );
  assert.equal((await status("plans", id, true)).statusCode, 409);
  assert.equal((await status("routes", route, true)).statusCode, 200);
  assert.equal((await call("GET", "/api/today", sales)).json().plans.length, 1);
});
test("manual plan editing protects recorded history and allows safe name changes", async () => {
  const id = await plan();
  const update = {
    name: "Updated plan",
    date: "2026-11-27",
    userId: 3,
    customerIds: [1, 2],
  };
  assert.equal(
    (await call("POST", `/api/admin/plans/${id}`, admin, update)).statusCode,
    200,
  );
  const details = (await call("GET", `/api/admin/plans/${id}`, admin)).json();
  assert.equal(details.stops.length, 2);
  assert.equal(details.assignee, "Meera Das");
  await app.db
    .prepare("UPDATE stops SET version=1,notes='Preserve me' WHERE plan_id=?")
    .run(id);
  assert.equal(
    (
      await call("POST", `/api/admin/plans/${id}`, admin, {
        ...update,
        date: "2026-11-28",
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await call("POST", `/api/admin/plans/${id}`, admin, {
        ...update,
        name: "Renamed only",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await call("GET", `/api/admin/plans/${id}`, admin)).json().stops[0].notes,
    "Preserve me",
  );
});
