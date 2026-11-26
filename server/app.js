import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  passwordHash,
  passwordMatches,
  fail,
  text,
  validDate,
  transaction,
} from "./security.js";
import { migrateModules } from "./modules/schema.js";
import { registerCatalog } from "./modules/catalog.js";
import { registerRoutes } from "./modules/routes.js";

export function businessDate(
  timezone = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata",
  now = new Date(),
) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const digest = (token) => createHash("sha256").update(token).digest("hex");

export async function createApp({
  dbPath = process.env.DB_PATH || "data/journey.sqlite",
  today = businessDate,
  serveStatic = true,
  logger = false,
} = {}) {
  if (dbPath !== ":memory:")
    mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','sales')), password_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, address TEXT NOT NULL, phone TEXT NOT NULL, zone TEXT NOT NULL, route TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL, scheduled_date TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL CHECK(status IN ('draft','active')), created_by INTEGER NOT NULL REFERENCES users(id));
    CREATE INDEX IF NOT EXISTS plans_assignment_date ON plans(user_id,scheduled_date,status);
    CREATE TABLE IF NOT EXISTS stops (id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL REFERENCES plans(id), customer_id INTEGER NOT NULL REFERENCES customers(id), position INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','visited','missed','zero_sales')), notes TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0, updated_at TEXT, UNIQUE(plan_id,customer_id));
    CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), fingerprint TEXT NOT NULL, response TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, stop_id INTEGER NOT NULL REFERENCES stops(id), description TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0), unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>=0), created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS orders_stop ON orders(stop_id);
  `);
  if (!db.prepare("SELECT id FROM users LIMIT 1").get()) {
    const password = process.env.DEMO_PASSWORD || "JourneyDemo!2026";
    const insert = db.prepare(
      "INSERT INTO users(username,name,role,password_hash) VALUES(?,?,?,?)",
    );
    insert.run(
      "admin_test",
      "Route administrator",
      "admin",
      passwordHash(password),
    );
    insert.run(
      "vansales_test01",
      "Arun Kumar",
      "sales",
      passwordHash(password),
    );
    insert.run("vansales_test02", "Meera Das", "sales", passwordHash(password));
    const names = [
      "Raja Variety",
      "Dutta Variety",
      "Puja Electronics",
      "Bhola Variety",
      "Sen General Store",
      "New Town Traders",
      "Mitra Stores",
      "Lake Road Retail",
      "City Provisions",
      "Bose Electronics",
    ];
    const customer = db.prepare(
      "INSERT INTO customers(name,code,address,phone,zone,route) VALUES(?,?,?,?,?,?)",
    );
    names.forEach((name, i) =>
      customer.run(
        name,
        `WBD${String(22793 + i).padStart(7, "0")}`,
        `${12 + i * 3} Market Road, Durgapur, West Bengal`,
        `80175182${String(90 + i).padStart(2, "0")}`,
        i < 5 ? "A Zone" : "B Zone",
        i < 5 ? "Durgapur market" : "Lake Road",
      ),
    );
  }
  transaction(db, () => migrateModules(db));
  const app = Fastify({ logger, bodyLimit: 64 * 1024 });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  app.decorate("db", db);
  app.addHook("onClose", () => db.close());
  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/")) return;
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");
    // A custom header plus same-origin requests prevents cross-site form submissions.
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
      request.headers["x-journey-request"] !== "1"
    )
      throw fail(403, "Request must originate from Journey Plan");
    if (
      [
        "/api/login",
        "/api/health",
        "/api/application-update",
        "/api/application-shell",
        "/api/app-version",
      ].includes(request.url.split("?")[0])
    )
      return;
    const session = request.cookies.journey_session;
    const user =
      session &&
      db
        .prepare(
          "SELECT u.id,u.username,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",
        )
        .get(digest(session), Date.now());
    if (!user) throw fail(401, "Please sign in again");
    request.user = user;
  });
  app.setErrorHandler((error, request, reply) => {
    if (!error.statusCode || error.statusCode >= 500) request.log.error(error);
    reply.code(error.statusCode || 500).send({
      message:
        error.statusCode && error.statusCode < 500
          ? error.message
          : "Something went wrong. Your saved work has not been changed.",
    });
  });
  const requireAdmin = (request) => {
    if (request.user.role !== "admin")
      throw fail(403, "Administrator access required");
  };
  registerCatalog(app, { db, requireAdmin });
  const { generate } = registerRoutes(app, { db, requireAdmin, today });
  const userData = (user) => ({
    ...user,
    date: today(),
    timezone: process.env.BUSINESS_TIMEZONE || "Asia/Kolkata",
  });
  app.get("/api/health", async () => ({ status: "ok" }));
  // API navigations bypass legacy offline navigation fallbacks. This serves only
  // the public shell; every business API still requires its normal session.
  app.get("/api/application-shell", async (_request, reply) => {
    if (!serveStatic || !existsSync(resolve("dist/index.html")))
      return reply.code(503).send({ message: "Build the application first" });
    return reply
      .type("text/html; charset=utf-8")
      .header("Cache-Control", "no-store")
      .send(readFileSync(resolve("dist/index.html"), "utf8"));
  });
  app.get("/api/application-update", async (_request, reply) =>
    reply
      .type("text/html; charset=utf-8")
      .header("Cache-Control", "no-store")
      .send(
        readFileSync(
          new URL("../public/application-update.html", import.meta.url),
          "utf8",
        ),
      ),
  );
  app.get("/api/app-version", async () =>
    existsSync(resolve("dist/version.json"))
      ? JSON.parse(readFileSync(resolve("dist/version.json"), "utf8"))
      : {
          version: "2.0.0",
          buildId: "development",
          features: "admin-modules-v2",
        },
  );
  app.post(
    "/api/login",
    {
      config: {
        rateLimit: {
          max: Number(process.env.LOGIN_RATE_LIMIT || 15),
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const { username, password } = request.body || {};
      if (!text(username, 100) || !text(password, 200))
        throw fail(400, "Enter a username and password");
      const user = db
        .prepare("SELECT * FROM users WHERE username=?")
        .get(username.trim());
      const fallback = db
        .prepare("SELECT password_hash FROM users LIMIT 1")
        .get().password_hash;
      const matches = passwordMatches(
        password,
        user?.password_hash || fallback,
      );
      if (!user || !matches || !user.active)
        throw fail(401, "Username or password is incorrect");
      if (request.cookies.journey_session)
        db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
          digest(request.cookies.journey_session),
        );
      db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
      const token = randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(token),
        user.id,
        Date.now() + 12 * 60 * 60 * 1000,
      );
      reply.setCookie("journey_session", token, {
        path: "/",
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.COOKIE_SECURE === "true",
        maxAge: 12 * 60 * 60,
      });
      return userData({
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      });
    },
  );
  app.get("/api/me", async (request) => userData(request.user));
  app.post("/api/logout", async (request, reply) => {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
      digest(request.cookies.journey_session),
    );
    reply.clearCookie("journey_session", { path: "/" });
    return { ok: true };
  });
  app.get("/api/admin/data", async (request) => {
    requireAdmin(request);
    return {
      users: db
        .prepare(
          "SELECT id,name,username FROM users WHERE role='sales' AND active=1 ORDER BY name",
        )
        .all(),
      customers: db
        .prepare("SELECT * FROM customers WHERE active=1 ORDER BY name")
        .all(),
      plans: db
        .prepare(
          "SELECT p.*,u.name AS assignee,(SELECT count(*) FROM stops s WHERE s.plan_id=p.id) AS customer_count FROM plans p JOIN users u ON p.user_id=u.id ORDER BY p.scheduled_date DESC,p.id DESC",
        )
        .all(),
    };
  });
  app.post("/api/plans", async (request, reply) => {
    requireAdmin(request);
    const { name, date, userId, customerIds, activate } = request.body || {};
    if (
      !text(name, 100) ||
      typeof date !== "string" ||
      !validDate(date) ||
      !Number.isInteger(userId) ||
      !Array.isArray(customerIds) ||
      customerIds.length > 200 ||
      !customerIds.every(Number.isInteger) ||
      new Set(customerIds).size !== customerIds.length ||
      typeof activate !== "boolean"
    )
      throw fail(
        400,
        "Provide a name, valid date, salesperson, and distinct customers (maximum 200)",
      );
    if (
      !db
        .prepare(
          "SELECT id FROM users WHERE id=? AND role='sales' AND active=1",
        )
        .get(userId)
    )
      throw fail(400, "Choose a valid salesperson");
    if (
      customerIds.some(
        (id) => !db.prepare("SELECT id FROM customers WHERE id=?").get(id),
      )
    )
      throw fail(400, "A selected customer no longer exists");
    db.exec("BEGIN");
    try {
      const result = db
        .prepare(
          "INSERT INTO plans(name,scheduled_date,user_id,status,created_by) VALUES(?,?,?,?,?)",
        )
        .run(
          name.trim(),
          date,
          userId,
          activate ? "active" : "draft",
          request.user.id,
        );
      const id = Number(result.lastInsertRowid);
      customerIds.forEach((customerId, position) =>
        db
          .prepare(
            "INSERT INTO stops(plan_id,customer_id,position) VALUES(?,?,?)",
          )
          .run(id, customerId, position),
      );
      db.exec("COMMIT");
      return reply.code(201).send({ id });
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
  app.post("/api/plans/:id/activate", async (request) => {
    requireAdmin(request);
    const result = db
      .prepare("UPDATE plans SET status='active' WHERE id=?")
      .run(request.params.id);
    if (!result.changes) throw fail(404, "Journey Plan not found");
    return { ok: true };
  });
  app.get("/api/today", async (request) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    generate();
    const date = today();
    const plans = db
      .prepare(
        "SELECT p.id,p.name,p.scheduled_date,coalesce(r.company_id,(SELECT c.company_id FROM stops s JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=p.id LIMIT 1)) AS company_id FROM plans p LEFT JOIN route_templates r ON r.id=p.route_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active' ORDER BY p.id",
      )
      .all(request.user.id, date);
    const stops = db
      .prepare(
        `SELECT s.*,c.name,c.code,c.address,c.phone,c.zone,c.route,c.company_id,c.sector,c.town,c.dealer_category,c.shop_category,c.visit_frequency,c.latitude,c.longitude,
        (SELECT name FROM masters WHERE id=c.stockist_id) AS stockist_name,
        (SELECT o.created_at FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id ORDER BY o.id DESC LIMIT 1) AS last_order_at,
        (SELECT o.quantity*o.unit_price_cents FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id ORDER BY o.id DESC LIMIT 1) AS last_order_cents,
        (SELECT avg(o.quantity*o.unit_price_cents) FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id) AS average_order_cents,
        p.name AS plan_name FROM stops s JOIN plans p ON p.id=s.plan_id JOIN customers c ON c.id=s.customer_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active' ORDER BY p.id,s.position`,
      )
      .all(request.user.id, date);
    const orders = db
      .prepare(
        `SELECT o.* FROM orders o JOIN stops s ON s.id=o.stop_id JOIN plans p ON p.id=s.plan_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active' ORDER BY o.id`,
      )
      .all(request.user.id, date);
    return { date, plans, stops, orders, fetchedAt: new Date().toISOString() };
  });
  app.post("/api/stops/:id/actions", async (request) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    const body = request.body || {};
    if (!text(body.operationId, 100) || !Number.isInteger(body.version))
      throw fail(400, "A valid operation and version are required");
    const fingerprint = JSON.stringify({ stopId: request.params.id, body });
    const prior = db
      .prepare("SELECT * FROM operations WHERE id=?")
      .get(body.operationId);
    if (prior) {
      if (
        prior.user_id !== request.user.id ||
        prior.fingerprint !== fingerprint
      )
        throw fail(409, "Operation identifier has already been used");
      return JSON.parse(prior.response);
    }
    const stop = db
      .prepare(
        "SELECT s.*,p.user_id,p.scheduled_date,p.status AS plan_status FROM stops s JOIN plans p ON p.id=s.plan_id WHERE s.id=? AND p.user_id=?",
      )
      .get(request.params.id, request.user.id);
    if (!stop) throw fail(404, "Customer visit not found");
    if (stop.scheduled_date !== today() || stop.plan_status !== "active")
      throw fail(
        409,
        "This plan is no longer active for today. Keep your notes and contact your administrator.",
      );
    if (stop.version !== body.version)
      throw fail(
        409,
        "This visit changed on another device. Refresh and review your saved work before retrying.",
      );
    if (
      !["pending", "visited", "missed", "zero_sales"].includes(body.status) ||
      typeof body.notes !== "string" ||
      body.notes.length > 2000
    )
      throw fail(
        400,
        "Provide a valid visit status and notes of at most 2,000 characters",
      );
    const order = body.order;
    if (
      order &&
      (!text(order.description, 150) ||
        !Number.isInteger(order.quantity) ||
        order.quantity < 1 ||
        order.quantity > 10000 ||
        typeof order.unitPrice !== "string" ||
        !/^\d{1,7}(\.\d{1,2})?$/.test(order.unitPrice))
    )
      throw fail(
        400,
        "Provide an item, quantity from 1 to 10,000, and a valid price with at most two decimals",
      );
    const stamp = new Date().toISOString();
    db.exec("BEGIN");
    try {
      db.prepare(
        "UPDATE stops SET status=?,notes=?,version=version+1,updated_at=? WHERE id=?",
      ).run(body.status, body.notes, stamp, stop.id);
      let orderId = null;
      if (order) {
        const [rupees, fraction = ""] = order.unitPrice.split(".");
        const cents = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
        orderId = Number(
          db
            .prepare(
              "INSERT INTO orders(stop_id,description,quantity,unit_price_cents,created_at) VALUES(?,?,?,?,?)",
            )
            .run(
              stop.id,
              order.description.trim(),
              order.quantity,
              cents,
              stamp,
            ).lastInsertRowid,
        );
      }
      const response = { ok: true, version: stop.version + 1, orderId };
      db.prepare("INSERT INTO operations VALUES(?,?,?,?)").run(
        body.operationId,
        request.user.id,
        fingerprint,
        JSON.stringify(response),
      );
      db.exec("COMMIT");
      return response;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
  const dist = resolve("dist");
  if (serveStatic && existsSync(dist)) {
    await app.register(staticFiles, {
      root: dist,
      preCompressed: true,
      maxAge: "1h",
      setHeaders(response, path) {
        if (
          path.includes(
            `${process.platform === "win32" ? "\\" : "/"}assets${process.platform === "win32" ? "\\" : "/"}`,
          )
        )
          response.setHeader(
            "Cache-Control",
            "public, max-age=31536000, immutable",
          );
        else response.setHeader("Cache-Control", "no-cache");
      },
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/api/"))
        return reply.code(404).send({ message: "Endpoint not found" });
      return reply.header("Cache-Control", "no-cache").sendFile("index.html");
    });
  }
  return app;
}
