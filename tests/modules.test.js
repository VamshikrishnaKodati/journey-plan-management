import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app.js";

let app, date, admin, sales;
const headers = { "x-journey-request": "1" };
async function login(username = "admin_test", password = "JourneyDemo!2026") {
  const result = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload: { username, password },
  });
  assert.equal(result.statusCode, 200, result.body);
  return result.cookies[0].value;
}
const request = (method, url, token, payload) =>
  app.inject({
    method,
    url,
    headers,
    cookies: { journey_session: token },
    ...(payload ? { payload } : {}),
  });
const route = (overrides = {}) => ({
  name: "Durgapur route",
  code: "DGP-001",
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
  customers: [
    { customer_id: 1, duration: 30, priority: "high" },
    { customer_id: 2, duration: 45, priority: "normal" },
  ],
  ...overrides,
});
async function saveRoute(overrides = {}) {
  const result = await request(
    "POST",
    "/api/admin/routes",
    admin,
    route(overrides),
  );
  assert.equal(result.statusCode, 201, result.body);
  return result.json().id;
}
beforeEach(async () => {
  date = "2026-11-26";
  app = await createApp({
    databaseUrl: "",
    dbPath: ":memory:",
    today: () => date,
    serveStatic: false,
  });
  admin = await login();
  sales = await login("vansales_test01");
});
afterEach(async () => {
  await app.close();
});

test("route generation is idempotent and carries sequence, duration, priority and schedule", async () => {
  await saveRoute();
  for (let n = 0; n < 2; n++) {
    const result = (await request("GET", "/api/today", sales)).json();
    assert.equal(result.plans.length, 1);
    assert.equal(result.stops.length, 2);
    assert.equal(result.stops[0].scheduled_time, "09:00");
    assert.equal(result.stops[1].scheduled_time, "09:30");
    assert.equal(result.stops[0].priority, "high");
    assert.equal(result.stops[1].duration, 45);
  }
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM plans").get()).n,
    1,
  );
});
test("route scheduling rejects overlaps and invalid input without partial writes", async () => {
  await saveRoute();
  for (const [overrides, status] of [
    [{ code: "DGP-002", start_time: "09:15" }, 409],
    [{ code: "DGP-002", warehouse_id: 999 }, 400],
    [{ code: "DGP-002", user_id: {} }, 400],
    [{ code: "DGP-002", customers: [null] }, 400],
    [{ code: "DGP-002", start_time: "23:30" }, 400],
    [{ code: "dgp-001", start_time: "15:00" }, 409],
  ]) {
    const result = await request(
      "POST",
      "/api/admin/routes",
      admin,
      route(overrides),
    );
    assert.equal(result.statusCode, status, result.body);
  }
  assert.equal(
    (
      await app.db
        .prepare("SELECT count(*)::int AS n FROM route_templates")
        .get()
    ).n,
    1,
  );
});
test("future, expired and unselected weekday routes do not appear today", async () => {
  await saveRoute({ valid_from: "2026-11-27" });
  await saveRoute({
    code: "EXPIRED",
    valid_from: "2026-11-01",
    valid_to: "2026-11-25",
  });
  await saveRoute({
    code: "FRIDAY",
    frequency: "weekly",
    weekdays: [5],
    start_time: "14:00",
  });
  assert.equal(
    (await request("GET", "/api/today", sales)).json().plans.length,
    0,
  );
  date = "2026-11-27";
  assert.equal(
    (await request("GET", "/api/today", sales)).json().plans.length,
    2,
  );
});
test("editing a route preserves current visits and regenerates future snapshots", async () => {
  const id = await saveRoute();
  const initial = (await request("GET", "/api/today", sales)).json();
  await request("GET", "/api/admin/progress?date=2026-11-27", admin);
  const update = await request(
    "POST",
    `/api/admin/routes/${id}`,
    admin,
    route({
      name: "Updated route",
      start_time: "10:00",
      customers: [{ customer_id: 3, duration: 20, priority: "low" }],
    }),
  );
  assert.equal(update.statusCode, 200, update.body);
  const current = (await request("GET", "/api/today", sales)).json();
  assert.equal(current.plans[0].id, initial.plans[0].id);
  assert.equal(current.stops.length, 2);
  assert.equal(current.stops[0].scheduled_time, "09:00");
  const future = (
    await request("GET", "/api/admin/progress?date=2026-11-27", admin)
  ).json();
  assert.equal(future.stops.length, 1);
  assert.equal(future.stops[0].name, "Puja Electronics");
  assert.equal(future.stops[0].scheduled_time, "10:00");
  assert.equal(
    (await request("POST", `/api/admin/routes/${id}`, admin, route()))
      .statusCode,
    409,
  );
});
test("route deletion cancels access while preserving recorded visit history", async () => {
  const id = await saveRoute();
  const stop = (await request("GET", "/api/today", sales)).json().stops[0];
  await request("POST", `/api/stops/${stop.id}/actions`, sales, {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "Historical note",
  });
  assert.equal(
    (await request("POST", `/api/admin/routes/${id}/delete`, admin, {}))
      .statusCode,
    200,
  );
  assert.equal(
    (await request("GET", "/api/admin/routes", admin)).json().length,
    0,
  );
  assert.equal(
    (await request("GET", "/api/today", sales)).json().plans.length,
    0,
  );
  assert.equal(
    (await request("GET", "/api/admin/progress?date=2026-11-26", admin)).json()
      .stops[0].notes,
    "Historical note",
  );
});
test("route activation and deactivation update visibility safely", async () => {
  const id = await saveRoute({ active: false });
  assert.equal(
    (await request("GET", "/api/today", sales)).json().stops.length,
    0,
  );
  assert.equal(
    (
      await request(
        "POST",
        `/api/admin/routes/${id}`,
        admin,
        route({ active: true }),
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (await request("GET", "/api/today", sales)).json().stops.length,
    2,
  );
  assert.equal(
    (
      await request(
        "POST",
        `/api/admin/routes/${id}`,
        admin,
        route({ active: false, version: 1 }),
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (await request("GET", "/api/today", sales)).json().stops.length,
    0,
  );
});
test("masters enforce company dependencies and prevent unsafe deactivation", async () => {
  const company = await request("POST", "/api/admin/masters", admin, {
    kind: "company",
    name: "Other Company",
  });
  assert.equal(company.statusCode, 201);
  const warehouse = await request("POST", "/api/admin/masters", admin, {
    kind: "warehouse",
    name: "Other Warehouse",
    company_id: company.json().id,
  });
  assert.equal(warehouse.statusCode, 201);
  assert.equal(
    (
      await request(
        "POST",
        "/api/admin/routes",
        admin,
        route({ warehouse_id: warehouse.json().id }),
      )
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await request("POST", "/api/admin/masters", admin, {
        id: 1,
        kind: "company",
        name: "Durgapur Distribution",
        active: false,
      })
    ).statusCode,
    409,
  );
});
test("customer create/edit validates coordinates and protects route relationships", async () => {
  const payload = {
    name: "New customer",
    code: "NEW-001",
    address: "10 Main Road",
    phone: "9876543210",
    company_id: 1,
    latitude: "23.55",
    longitude: "87.30",
    active: true,
  };
  const response = await request(
    "POST",
    "/api/admin/customers",
    admin,
    payload,
  );
  assert.equal(response.statusCode, 201, response.body);
  assert.equal(
    (await request("POST", "/api/admin/customers", admin, payload)).statusCode,
    409,
  );
  assert.equal(
    (
      await request(
        "POST",
        `/api/admin/customers/${response.json().id}`,
        admin,
        { ...payload, latitude: "95" },
      )
    ).statusCode,
    400,
  );
  const updated = await request(
    "POST",
    `/api/admin/customers/${response.json().id}`,
    admin,
    { ...payload, name: "Renamed customer" },
  );
  assert.equal(updated.statusCode, 200);
});
test("CSV preview is read-only; invalid rows prevent all writes; valid imports commit together", async () => {
  const valid =
    'name,code,address,phone,company_id\r\n"Example, Store",CSV-1,"10, Main Road",9876543210,1\r\nSecond Store,CSV-2,20 Road,9876543211,1';
  const initial = (
    await app.db.prepare("SELECT count(*)::int AS n FROM customers").get()
  ).n;
  const preview = await request("POST", "/api/admin/customers/import", admin, {
    csv: valid,
  });
  assert.equal(preview.json().valid, true);
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM customers").get()).n,
    initial,
  );
  const bad = await request("POST", "/api/admin/customers/import", admin, {
    csv: valid + "\r\nBroken,CSV-3,No phone,,1",
    commit: true,
  });
  assert.equal(bad.json().valid, false);
  assert.equal(bad.json().errors[0].row, 4);
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM customers").get()).n,
    initial,
  );
  const imported = await request("POST", "/api/admin/customers/import", admin, {
    csv: valid,
    commit: true,
  });
  assert.equal(imported.json().imported, 2);
  const duplicate = await request(
    "POST",
    "/api/admin/customers/import",
    admin,
    { csv: valid, commit: true },
  );
  assert.equal(duplicate.json().valid, false);
});
test("CSV export escapes spreadsheet formula cells", async () => {
  await app.db.prepare("UPDATE customers SET name=? WHERE id=1").run("=1+1");
  const exported = await request("GET", "/api/admin/customers/export", admin);
  assert.equal(exported.statusCode, 200);
  assert.ok(exported.body.includes("'=1+1"));
});

test("CSV accepts named company/stockist references and rejects ambiguous headers", async () => {
  const csv =
    "name,code,address,phone,company_name,stockist_name\r\nNamed Shop,NAMED-1,10 Main Road,9876543210,Durgapur Distribution,Sumit Traders";
  const response = await request("POST", "/api/admin/customers/import", admin, {
    csv,
    commit: true,
  });
  assert.equal(response.json().imported, 1, response.body);
  const customer = await app.db
    .prepare("SELECT company_id,stockist_id FROM customers WHERE code=?")
    .get("NAMED-1");
  assert.equal(customer.company_id, 1);
  assert.equal(customer.stockist_id, 4);
  const bad = await request("POST", "/api/admin/customers/import", admin, {
    csv: "name,code,address,phone,phone\r\nShop,X,Address,9876543210,9876543211",
    commit: true,
  });
  assert.equal(bad.statusCode, 400);
});
test("user provisioning, own-account protection, and deactivation invalidate access", async () => {
  assert.equal(
    (
      await request("POST", "/api/admin/users", admin, {
        id: 1,
        name: "Admin",
        username: "admin_test",
        role: "admin",
        active: false,
      })
    ).statusCode,
    400,
  );
  const payload = {
    name: "New employee",
    username: "new_employee",
    password: "NewPassword!2026",
    role: "sales",
    employee_role_id: 5,
    active: true,
  };
  const created = await request("POST", "/api/admin/users", admin, payload);
  assert.equal(created.statusCode, 201, created.body);
  const token = await login(payload.username, payload.password);
  assert.equal((await request("GET", "/api/me", token)).statusCode, 200);
  assert.equal(
    (
      await request("POST", "/api/admin/users", admin, {
        ...payload,
        id: created.json().id,
        password: "",
        active: false,
      })
    ).statusCode,
    200,
  );
  assert.equal((await request("GET", "/api/me", token)).statusCode, 401);
});
test("unplanned visits are scoped to the assigned company and duplicates are rejected", async () => {
  await saveRoute();
  const snapshot = (await request("GET", "/api/today", sales)).json();
  const candidates = (
    await request("GET", "/api/customer-directory", sales)
  ).json();
  assert.ok(!candidates.some((customer) => customer.id === 1));
  assert.ok(candidates.some((customer) => customer.id === 3));
  const result = await request("POST", "/api/unplanned", sales, {
    planId: snapshot.plans[0].id,
    customerId: 3,
  });
  assert.equal(result.statusCode, 201, result.body);
  assert.equal(
    (
      await request("POST", "/api/unplanned", sales, {
        planId: snapshot.plans[0].id,
        customerId: 3,
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await request("POST", "/api/unplanned", await login("vansales_test02"), {
        planId: snapshot.plans[0].id,
        customerId: 4,
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (await request("GET", "/api/today", sales))
      .json()
      .stops.filter((stop) => stop.unplanned).length,
    1,
  );
});
test("dashboard counts are calculated from records and sales cannot access admin modules", async () => {
  await saveRoute();
  const dashboard = (
    await request("GET", "/api/admin/dashboard", admin)
  ).json();
  assert.equal(dashboard.counts.routes, 1);
  assert.equal(dashboard.counts.customers, 10);
  assert.equal(dashboard.counts.pendingVisits, 2);
  for (const path of [
    "/api/admin/catalog",
    "/api/admin/dashboard",
    "/api/admin/routes",
    "/api/admin/progress",
  ])
    assert.equal((await request("GET", path, sales)).statusCode, 403);
});
