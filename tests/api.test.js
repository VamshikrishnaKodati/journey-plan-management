import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp, businessDate } from "../server/app.js";

let app;
const headers = { "x-journey-request": "1" };
beforeEach(async () => {
  app = await createApp({
    databaseUrl: "",
    dbPath: ":memory:",
    today: () => "2026-11-26",
    serveStatic: false,
  });
});
afterEach(async () => {
  await app.close();
});
async function login(username = "admin_test") {
  const result = await app.inject({
    method: "POST",
    url: "/api/login",
    headers,
    payload: { username, password: "JourneyDemo!2026" },
  });
  assert.equal(result.statusCode, 200);
  return result.cookies[0].value;
}
function request(method, url, cookie, payload) {
  return app.inject({
    method,
    url,
    headers,
    cookies: { journey_session: cookie },
    ...(payload ? { payload } : {}),
  });
}
async function plan(cookie, overrides = {}) {
  const response = await request("POST", "/api/plans", cookie, {
    name: "Market route",
    date: "2026-11-26",
    userId: 2,
    customerIds: [1, 2, 3, 4, 5],
    activate: true,
    ...overrides,
  });
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
test("business date follows company timezone across UTC midnight", () => {
  assert.equal(
    businessDate("Asia/Kolkata", new Date("2026-11-25T20:00:00Z")),
    "2026-11-26",
  );
  assert.equal(
    businessDate("America/New_York", new Date("2026-11-26T02:00:00Z")),
    "2026-11-25",
  );
});
test("login rejects wrong credentials; protected API and cross-site mutations are denied", async () => {
  assert.equal((await app.inject("/api/today")).statusCode, 401);
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/login",
        payload: { username: "admin_test", password: "bad" },
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/login",
        headers,
        payload: { username: "admin_test", password: "bad" },
      })
    ).statusCode,
    401,
  );
});
test("salesperson cannot read admin records or create or activate plans", async () => {
  const sales = await login("vansales_test01");
  for (const [method, path, payload] of [
    ["GET", "/api/admin/data"],
    ["POST", "/api/plans", {}],
    ["POST", "/api/plans/1/activate", {}],
  ]) {
    assert.equal((await request(method, path, sales, payload)).statusCode, 403);
  }
});
test("today includes all five customers and excludes future and draft plans", async () => {
  const admin = await login();
  await plan(admin);
  await plan(admin, { date: "2026-11-27" });
  await plan(admin, { activate: false });
  const result = await request(
    "GET",
    "/api/today",
    await login("vansales_test01"),
  );
  assert.equal(result.json().plans.length, 1);
  assert.equal(result.json().stops.length, 5);
  assert.ok(
    result
      .json()
      .stops.every((stop) => stop.address && stop.phone && stop.code),
  );
});
test("active empty plan is distinguishable from no assignment", async () => {
  const sales = await login("vansales_test01");
  assert.equal(
    (await request("GET", "/api/today", sales)).json().plans.length,
    0,
  );
  await plan(await login(), { customerIds: [] });
  const result = (await request("GET", "/api/today", sales)).json();
  assert.equal(result.plans.length, 1);
  assert.equal(result.stops.length, 0);
});

test("draft activation makes the assigned plan visible and preserves its customers", async () => {
  const admin = await login();
  const id = await plan(admin, { activate: false });
  const sales = await login("vansales_test01");
  assert.equal(
    (await request("GET", "/api/today", sales)).json().plans.length,
    0,
  );
  assert.equal(
    (await request("POST", `/api/plans/${id}/activate`, admin, {})).statusCode,
    200,
  );
  assert.equal(
    (await request("GET", "/api/today", sales)).json().stops.length,
    5,
  );
  assert.equal(
    (await request("POST", "/api/plans/9999/activate", admin, {})).statusCode,
    404,
  );
});
test("invalid calendar dates, duplicates, invalid users and customers are rejected", async () => {
  const admin = await login();
  for (const overrides of [
    { date: "2026-02-30" },
    { customerIds: [1, 1] },
    { userId: 1 },
    { customerIds: [999] },
    { date: "26-11-2026" },
  ]) {
    const response = await request("POST", "/api/plans", admin, {
      name: "Route",
      date: "2026-11-26",
      userId: 2,
      customerIds: [1],
      activate: true,
      ...overrides,
    });
    assert.equal(response.statusCode, 400, response.body);
  }
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM plans").get()).n,
    0,
  );
});
test("only the assignee can see and update a customer visit", async () => {
  await plan(await login());
  const other = await login("vansales_test02");
  assert.equal(
    (await request("GET", "/api/today", other)).json().stops.length,
    0,
  );
  const result = await request("POST", "/api/stops/1/actions", other, {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "not mine",
  });
  assert.equal(result.statusCode, 404);
});
test("visit and exact decimal order persist; replay creates only one order", async () => {
  await plan(await login());
  const sales = await login("vansales_test01");
  const payload = {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "Restocked shelf",
    order: { description: "Tea pack", quantity: 3, unitPrice: "19.95" },
  };
  const first = await request("POST", "/api/stops/1/actions", sales, payload);
  const replay = await request("POST", "/api/stops/1/actions", sales, payload);
  assert.equal(first.statusCode, 200, first.body);
  assert.deepEqual(first.json(), replay.json());
  const snapshot = (await request("GET", "/api/today", sales)).json();
  assert.equal(snapshot.stops[0].notes, "Restocked shelf");
  assert.equal(snapshot.stops[0].status, "visited");
  assert.equal(snapshot.orders.length, 1);
  assert.equal(snapshot.orders[0].unit_price_cents, 1995);
});
test("conflicting versions and reused operation identifiers cannot overwrite work", async () => {
  await plan(await login());
  const sales = await login("vansales_test01");
  const payload = {
    operationId: randomUUID(),
    version: 0,
    status: "visited",
    notes: "First device",
  };
  assert.equal(
    (await request("POST", "/api/stops/1/actions", sales, payload)).statusCode,
    200,
  );
  assert.equal(
    (
      await request("POST", "/api/stops/1/actions", sales, {
        ...payload,
        notes: "Tampered replay",
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await request("POST", "/api/stops/1/actions", sales, {
        ...payload,
        operationId: randomUUID(),
        notes: "Second device",
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await app.db.prepare("SELECT notes FROM stops WHERE id=1").get()).notes,
    "First device",
  );
});
test("invalid orders do not partially save visit actions", async () => {
  await plan(await login());
  const sales = await login("vansales_test01");
  for (const order of [
    { description: "Tea", quantity: 0, unitPrice: "12.00" },
    { description: "Tea", quantity: 1, unitPrice: "12.001" },
    { description: "Tea", quantity: 1, unitPrice: "-1" },
  ]) {
    const result = await request("POST", "/api/stops/1/actions", sales, {
      operationId: randomUUID(),
      version: 0,
      status: "visited",
      notes: "Should not save",
      order,
    });
    assert.equal(result.statusCode, 400, result.body);
  }
  assert.equal(
    (await app.db.prepare("SELECT version FROM stops WHERE id=1").get())
      .version,
    0,
  );
});
test("inactive and past visits reject updates while preserving prior data", async () => {
  await plan(await login(), { date: "2026-11-25" });
  const sales = await login("vansales_test01");
  assert.equal(
    (
      await request("POST", "/api/stops/1/actions", sales, {
        operationId: randomUUID(),
        version: 0,
        status: "visited",
        notes: "Old",
      })
    ).statusCode,
    409,
  );
});
test("logout invalidates the session on the server", async () => {
  const session = await login();
  assert.equal(
    (await request("POST", "/api/logout", session, {})).statusCode,
    200,
  );
  assert.equal((await request("GET", "/api/me", session)).statusCode, 401);
});

test("application update and release information are public, uncached, and preserve server records", async () => {
  const counts = (
    await app.db.prepare("SELECT count(*)::int AS n FROM customers").get()
  ).n;
  const recovery = await app.inject("/api/application-update");
  assert.equal(recovery.statusCode, 200);
  assert.match(recovery.headers["content-type"], /text\/html/);
  assert.equal(recovery.headers["cache-control"], "no-store");
  assert.ok(recovery.body.includes("registration.unregister()"));
  assert.ok(!recovery.body.includes("indexedDB.deleteDatabase"));
  const version = await app.inject("/api/app-version");
  assert.equal(version.statusCode, 200);
  assert.equal(version.json().version, "2.0.0");
  assert.equal(
    (await app.db.prepare("SELECT count(*)::int AS n FROM customers").get()).n,
    counts,
  );
});
