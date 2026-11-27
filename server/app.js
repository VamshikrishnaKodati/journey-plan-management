import { registerRecordActions } from "./modules/record-actions.js";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import cors from "@fastify/cors";
import { randomBytes, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { passwordMatches, fail, text, validDate } from "./security.js";
import { openDatabase } from "./db.js";
import { migrateModules, seedDatabase } from "./modules/schema.js";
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
const bearerToken = (request) =>
  request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || null;
const sessionToken = (request) =>
  request.cookies.journey_session || bearerToken(request);

export async function createApp({
  databaseUrl = process.env.DATABASE_URL,
  dbPath = process.env.PGLITE_PATH ||
    (process.env.NODE_ENV === "test" ? ":memory:" : "data/pglite"),
  today = businessDate,
  serveStatic = true,
  logger = false,
  migrate = process.env.DB_MIGRATE !== "false",
  seed = process.env.DB_SEED !== "false",
  corsOrigins = (process.env.APP_ORIGINS || "").split(",").filter(Boolean),
} = {}) {
  const db = await openDatabase({ url: databaseUrl, path: dbPath });
  if (migrate) await migrateModules(db, today());
  if (seed) await seedDatabase(db);
  const app = Fastify({ logger, bodyLimit: 64 * 1024, trustProxy: true });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  if (corsOrigins.length)
    await app.register(cors, {
      origin: corsOrigins,
      credentials: true,
      allowedHeaders: ["Content-Type", "X-Journey-Request", "Authorization"],
    });
  app.decorate("db", db);
  app.addHook("onClose", async () => db.close());
  const publicPaths = new Set([
    "/api/login",
    "/api/mobile/login",
    "/api/health",
    "/api/application-update",
    "/api/application-shell",
    "/api/app-version",
    "/api/test/reset",
  ]);
  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/")) return;
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");
    const path = request.url.split("?")[0];
    // A custom header plus same-origin requests prevents cross-site form submissions.
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
      request.headers["x-journey-request"] !== "1" &&
      !path.startsWith("/api/test/")
    )
      throw fail(403, "Request must originate from Journey Plan");
    if (publicPaths.has(path) || path.startsWith("/api/test/")) return;
    const token = sessionToken(request);
    const user =
      token &&
      (await db
        .prepare(
          "SELECT u.id,u.username,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",
        )
        .get(digest(token), Date.now()));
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
  const { generate, validateRoute } = registerRoutes(app, {
    db,
    requireAdmin,
    today,
  });
  const { setPlanStatus } = registerRecordActions(app, {
    db,
    requireAdmin,
    today,
    validateRoute,
  });
  const userData = (user) => ({
    ...user,
    date: today(),
    timezone: process.env.BUSINESS_TIMEZONE || "Asia/Kolkata",
  });
  app.get("/api/health", async () => {
    await db.prepare("SELECT 1 AS ok").get();
    return { status: "ok", database: "ok" };
  });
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
  app.get("/api/app-version", async () => {
    if (existsSync(resolve("dist/version.json")))
      return JSON.parse(readFileSync(resolve("dist/version.json"), "utf8"));
    return {
      version: process.env.APP_VERSION || "2.0.0",
      buildId: process.env.APP_BUILD || "development",
      features: "admin-modules-v2",
    };
  });
  async function authenticate(username, password) {
    if (!text(username, 100) || !text(password, 200))
      throw fail(400, "Enter a username and password");
    const user = await db
      .prepare("SELECT * FROM users WHERE username=?")
      .get(username.trim());
    const fallback = await db
      .prepare("SELECT password_hash FROM users LIMIT 1")
      .get();
    const matches = passwordMatches(
      password,
      user?.password_hash || fallback?.password_hash,
    );
    if (!user || !matches || !user.active)
      throw fail(401, "Username or password is incorrect");
    return user;
  }
  async function createSession(user, mobile) {
    await db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
    const token = randomBytes(32).toString("hex");
    const expires = Date.now() + (mobile ? 30 * 24 : 12) * 60 * 60 * 1000;
    await db
      .prepare("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)")
      .run(digest(token), user.id, expires);
    return { token, expires };
  }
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
      const user = await authenticate(username, password);
      if (request.cookies.journey_session)
        await db
          .prepare("DELETE FROM sessions WHERE token_hash=?")
          .run(digest(request.cookies.journey_session));
      const { token } = await createSession(user, false);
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
  app.post(
    "/api/mobile/login",
    {
      config: {
        rateLimit: {
          max: Number(process.env.LOGIN_RATE_LIMIT || 15),
          timeWindow: "1 minute",
        },
      },
    },
    async (request) => {
      const { username, password } = request.body || {};
      const user = await authenticate(username, password);
      const { token, expires } = await createSession(user, true);
      return {
        token,
        expiresAt: new Date(expires).toISOString(),
        user: userData({
          id: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
        }),
      };
    },
  );
  app.get("/api/me", async (request) => userData(request.user));
  app.post("/api/logout", async (request, reply) => {
    const token = sessionToken(request);
    if (token)
      await db
        .prepare("DELETE FROM sessions WHERE token_hash=?")
        .run(digest(token));
    reply.clearCookie("journey_session", { path: "/" });
    return { ok: true };
  });
  app.get("/api/admin/data", async (request) => {
    requireAdmin(request);
    return {
      users: await db
        .prepare(
          "SELECT id,name,username FROM users WHERE role='sales' AND active=1 ORDER BY name",
        )
        .all(),
      customers: await db
        .prepare("SELECT * FROM customers WHERE active=1 ORDER BY name")
        .all(),
      plans: await db
        .prepare(
          "SELECT p.*,u.name AS assignee,(SELECT count(*)::int FROM stops s WHERE s.plan_id=p.id) AS customer_count FROM plans p JOIN users u ON p.user_id=u.id ORDER BY p.scheduled_date DESC,p.id DESC",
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
      !(await db
        .prepare(
          "SELECT id FROM users WHERE id=? AND role='sales' AND active=1",
        )
        .get(userId))
    )
      throw fail(400, "Choose a valid salesperson");
    for (const id of customerIds)
      if (!(await db.prepare("SELECT id FROM customers WHERE id=?").get(id)))
        throw fail(400, "A selected customer no longer exists");
    const id = await db.transaction(async (tx) => {
      const result = await tx
        .prepare(
          "INSERT INTO plans(name,scheduled_date,user_id,status,created_by) VALUES(?,?,?,?,?) RETURNING id",
        )
        .run(
          name.trim(),
          date,
          userId,
          activate ? "active" : "draft",
          request.user.id,
        );
      const planId = Number(result.lastInsertRowid);
      for (const [position, customerId] of customerIds.entries())
        await tx
          .prepare(
            "INSERT INTO stops(plan_id,customer_id,position) VALUES(?,?,?)",
          )
          .run(planId, customerId, position);
      return planId;
    });
    return reply.code(201).send({ id });
  });
  app.post("/api/plans/:id/activate", async (request) => {
    requireAdmin(request);
    return setPlanStatus(Number(request.params.id), true);
  });
  app.get("/api/today", async (request) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    await generate();
    const date = today();
    const plans = await db
      .prepare(
        "SELECT p.id,p.name,p.scheduled_date,coalesce(r.company_id,(SELECT c.company_id FROM stops s JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=p.id LIMIT 1)) AS company_id FROM plans p LEFT JOIN route_templates r ON r.id=p.route_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active' ORDER BY p.id",
      )
      .all(request.user.id, date);
    const stops = await db
      .prepare(
        `SELECT s.*,c.name,c.code,c.address,c.phone,c.zone,c.route,c.company_id,c.sector,c.town,c.dealer_category,c.shop_category,coalesce(nullif(s.visit_frequency,''),c.visit_frequency) AS visit_frequency,c.latitude,c.longitude,
        (SELECT name FROM masters WHERE id=c.stockist_id) AS stockist_name,
        (SELECT o.created_at FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id ORDER BY o.id DESC LIMIT 1) AS last_order_at,
        (SELECT o.quantity*o.unit_price_cents FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id ORDER BY o.id DESC LIMIT 1) AS last_order_cents,
        (SELECT avg(o.quantity*o.unit_price_cents)::int FROM orders o JOIN stops z ON z.id=o.stop_id WHERE z.customer_id=c.id) AS average_order_cents,
        p.name AS plan_name FROM stops s JOIN plans p ON p.id=s.plan_id JOIN customers c ON c.id=s.customer_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active' ORDER BY p.id,s.position`,
      )
      .all(request.user.id, date);
    const orders = await db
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
    const prior = await db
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
    const stop = await db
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
    return db.transaction(async (tx) => {
      await tx
        .prepare(
          "UPDATE stops SET status=?,notes=?,version=version+1,updated_at=? WHERE id=?",
        )
        .run(body.status, body.notes, stamp, stop.id);
      let orderId = null;
      if (order) {
        const [rupees, fraction = ""] = order.unitPrice.split(".");
        const cents = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
        orderId = Number(
          (
            await tx
              .prepare(
                "INSERT INTO orders(stop_id,description,quantity,unit_price_cents,created_at) VALUES(?,?,?,?,?) RETURNING id",
              )
              .run(
                stop.id,
                order.description.trim(),
                order.quantity,
                cents,
                stamp,
              )
          ).lastInsertRowid,
        );
      }
      const response = { ok: true, version: stop.version + 1, orderId };
      await tx
        .prepare(
          "INSERT INTO operations(id,user_id,fingerprint,response) VALUES(?,?,?,?)",
        )
        .run(
          body.operationId,
          request.user.id,
          fingerprint,
          JSON.stringify(response),
        );
      return response;
    });
  });
  if (process.env.E2E === "1") {
    const e2eSecret = (request) => {
      if (request.headers["x-e2e-secret"] !== (process.env.E2E_SECRET || "e2e"))
        throw fail(403, "Forbidden");
    };
    app.post("/api/test/reset", async (request) => {
      e2eSecret(request);
      await db.exec(
        "TRUNCATE operations, orders, stops, plans, route_customers, route_templates, sessions, customers, users, masters RESTART IDENTITY CASCADE",
      );
      await seedDatabase(db);
      return { ok: true };
    });
    app.post("/api/test/expire-sessions", async (request) => {
      e2eSecret(request);
      await db.prepare("DELETE FROM sessions").run();
      return { ok: true };
    });
  }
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
