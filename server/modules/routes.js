import { fail, text, validDate, transaction } from "../security.js";

export const minuteOf = (time) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const timeOf = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function registerRoutes(app, { db, requireAdmin, today }) {
  const masters = (id, kind, companyId) => {
    const record =
      Number.isInteger(id) &&
      db
        .prepare("SELECT * FROM masters WHERE id=? AND kind=? AND active=1")
        .get(id, kind);
    if (!record || (companyId && record.company_id !== companyId))
      throw fail(400, `Choose a valid ${kind} for the selected company`);
    return record;
  };
  function routeData(body, id) {
    if (!Number.isInteger(body.user_id) || body.user_id < 1)
      throw fail(400, "Choose a valid salesperson");
    if (
      !text(body.name, 100) ||
      !text(body.code, 50) ||
      !validDate(body.valid_from) ||
      !validDate(body.valid_to) ||
      body.valid_to < body.valid_from
    )
      throw fail(400, "Provide a route name, code, and valid date range");
    if (
      !["daily", "weekly"].includes(body.frequency) ||
      typeof body.start_time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.start_time) ||
      typeof body.active !== "boolean"
    )
      throw fail(400, "Choose a frequency, start time, and active status");
    masters(body.company_id, "company");
    masters(body.role_id, "role");
    if (body.warehouse_id)
      masters(body.warehouse_id, "warehouse", body.company_id);
    if (body.vehicle_id) masters(body.vehicle_id, "vehicle", body.company_id);
    const user = db
      .prepare("SELECT * FROM users WHERE id=? AND active=1 AND role='sales'")
      .get(body.user_id);
    if (!user || user.employee_role_id !== body.role_id)
      throw fail(
        400,
        "Choose an active salesperson matching the assignment role",
      );
    const days =
      body.frequency === "daily" ? [0, 1, 2, 3, 4, 5, 6] : body.weekdays;
    if (
      !Array.isArray(days) ||
      !days.length ||
      days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(days).size !== days.length
    )
      throw fail(400, "Choose at least one distinct weekday");
    if (
      !Array.isArray(body.customers) ||
      body.customers.some(
        (stop) =>
          !stop ||
          typeof stop !== "object" ||
          !Number.isInteger(stop.customer_id),
      ) ||
      body.customers.length > 200 ||
      new Set(body.customers.map((item) => item.customer_id)).size !==
        body.customers.length
    )
      throw fail(400, "Choose up to 200 distinct customers");
    let end = minuteOf(body.start_time);
    for (const stop of body.customers) {
      const customer =
        Number.isInteger(stop.customer_id) &&
        db
          .prepare("SELECT * FROM customers WHERE id=? AND active=1")
          .get(stop.customer_id);
      if (!customer || customer.company_id !== body.company_id)
        throw fail(
          400,
          "Each customer must be active and belong to the route company",
        );
      if (
        !Number.isInteger(stop.duration) ||
        stop.duration < 1 ||
        stop.duration > 480 ||
        !["low", "normal", "high"].includes(stop.priority)
      )
        throw fail(
          400,
          "Each visit needs a duration of 1–480 minutes and a valid priority",
        );
      end += stop.duration;
    }
    if (end > 24 * 60)
      throw fail(400, "The visit schedule must finish before midnight");
    if (
      db
        .prepare(
          "SELECT id FROM route_templates WHERE lower(code)=lower(?) AND id<>?",
        )
        .get(body.code.trim(), id || 0)
    )
      throw fail(409, "Route code already exists");
    if (body.active && body.customers.length) {
      const peers = db
        .prepare(
          "SELECT r.*,coalesce((SELECT sum(duration) FROM route_customers WHERE route_id=r.id),0) AS minutes FROM route_templates r WHERE r.user_id=? AND r.active=1 AND r.archived=0 AND r.id<>? AND r.valid_from<=? AND r.valid_to>=?",
        )
        .all(body.user_id, id || 0, body.valid_to, body.valid_from);
      for (const peer of peers) {
        const first =
          body.valid_from > peer.valid_from ? body.valid_from : peer.valid_from;
        const last =
          body.valid_to < peer.valid_to ? body.valid_to : peer.valid_to;
        const peerDays = JSON.parse(peer.weekdays);
        let overlapsDay = false;
        for (
          let day = new Date(`${first}T12:00:00Z`), n = 0;
          n < 7 && day.toISOString().slice(0, 10) <= last;
          n++, day.setUTCDate(day.getUTCDate() + 1)
        )
          if (
            days.includes(day.getUTCDay()) &&
            peerDays.includes(day.getUTCDay())
          )
            overlapsDay = true;
        if (
          overlapsDay &&
          minuteOf(body.start_time) <
            minuteOf(peer.start_time) + peer.minutes &&
          end > minuteOf(peer.start_time)
        )
          throw fail(
            409,
            `Schedule overlaps ${peer.name} for this salesperson`,
          );
      }
    }
    return { ...body, weekdays: days };
  }
  function generate(date = today()) {
    const routes = db
      .prepare(
        "SELECT r.* FROM route_templates r JOIN users u ON u.id=r.user_id WHERE r.active=1 AND r.archived=0 AND u.active=1 AND u.role='sales' AND r.valid_from<=? AND r.valid_to>=?",
      )
      .all(date, date);
    for (const route of routes) {
      if (
        !JSON.parse(route.weekdays).includes(
          new Date(`${date}T12:00:00Z`).getUTCDay(),
        )
      )
        continue;
      transaction(db, () => {
        let plan = db
          .prepare("SELECT * FROM plans WHERE route_id=? AND scheduled_date=?")
          .get(route.id, date);
        if (plan && (date <= today() || plan.route_version === route.version)) {
          if (date >= today() && plan.status !== "active")
            db.prepare("UPDATE plans SET status='active' WHERE id=?").run(
              plan.id,
            );
          return;
        }
        if (plan) {
          // Future, unvisited snapshots may change; current and historical visits are immutable.
          if (
            db
              .prepare("SELECT id FROM stops WHERE plan_id=? AND version>0")
              .get(plan.id)
          )
            return;
          db.prepare("DELETE FROM stops WHERE plan_id=?").run(plan.id);
          db.prepare(
            "UPDATE plans SET name=?,user_id=?,status='active',route_version=? WHERE id=?",
          ).run(route.name, route.user_id, route.version, plan.id);
        } else {
          const admin = db
            .prepare(
              "SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1",
            )
            .get();
          const result = db
            .prepare(
              "INSERT INTO plans(name,scheduled_date,user_id,status,created_by,route_id,route_version) VALUES(?,?,?,'active',?,?,?)",
            )
            .run(
              route.name,
              date,
              route.user_id,
              admin.id,
              route.id,
              route.version,
            );
          plan = { id: Number(result.lastInsertRowid) };
        }
        const stops = db
          .prepare(
            "SELECT rc.* FROM route_customers rc JOIN customers c ON c.id=rc.customer_id WHERE rc.route_id=? AND c.active=1 ORDER BY rc.position",
          )
          .all(route.id);
        const insert = db.prepare(
          "INSERT INTO stops(plan_id,customer_id,position,duration,priority,scheduled_time) VALUES(?,?,?,?,?,?)",
        );
        let minute = minuteOf(route.start_time);
        for (const stop of stops) {
          insert.run(
            plan.id,
            stop.customer_id,
            stop.position,
            stop.duration,
            stop.priority,
            timeOf(minute),
          );
          minute += stop.duration;
        }
      });
    }
  }
  app.get("/api/admin/routes", async (request) => {
    requireAdmin(request);
    return db
      .prepare(
        "SELECT r.*,c.name AS company_name,w.name AS warehouse_name,v.name AS vehicle_name,u.name AS assignee,m.name AS role_name,(SELECT count(*) FROM route_customers rc WHERE rc.route_id=r.id) AS customer_count FROM route_templates r JOIN masters c ON c.id=r.company_id LEFT JOIN masters w ON w.id=r.warehouse_id LEFT JOIN masters v ON v.id=r.vehicle_id JOIN users u ON u.id=r.user_id JOIN masters m ON m.id=r.role_id WHERE r.archived=0 ORDER BY r.id DESC",
      )
      .all()
      .map((route) => ({
        ...route,
        weekdays: JSON.parse(route.weekdays),
        customers: db
          .prepare(
            "SELECT * FROM route_customers WHERE route_id=? ORDER BY position",
          )
          .all(route.id),
      }));
  });
  const saveRoute = (request, id) => {
    requireAdmin(request);
    const body = routeData(request.body || {}, id);
    if (id) {
      const old = db
        .prepare("SELECT * FROM route_templates WHERE id=? AND archived=0")
        .get(id);
      if (!old) throw fail(404, "Route not found");
      if (old.version !== body.version)
        throw fail(
          409,
          "Route changed on another screen. Reload before editing.",
        );
    }
    return transaction(db, () => {
      const values = [
        body.name.trim(),
        body.code.trim(),
        body.company_id,
        body.warehouse_id || null,
        body.vehicle_id || null,
        body.role_id,
        body.user_id,
        body.valid_from,
        body.valid_to,
        body.active ? 1 : 0,
        body.frequency,
        JSON.stringify(body.weekdays),
        body.start_time,
      ];
      if (id) {
        db.prepare(
          "UPDATE route_templates SET name=?,code=?,company_id=?,warehouse_id=?,vehicle_id=?,role_id=?,user_id=?,valid_from=?,valid_to=?,active=?,frequency=?,weekdays=?,start_time=?,version=version+1 WHERE id=?",
        ).run(...values, id);
        db.prepare("DELETE FROM route_customers WHERE route_id=?").run(id);
      } else
        id = Number(
          db
            .prepare(
              "INSERT INTO route_templates(name,code,company_id,warehouse_id,vehicle_id,role_id,user_id,valid_from,valid_to,active,frequency,weekdays,start_time) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            )
            .run(...values).lastInsertRowid,
        );
      const insert = db.prepare(
        "INSERT INTO route_customers(route_id,customer_id,position,duration,priority) VALUES(?,?,?,?,?)",
      );
      body.customers.forEach((stop, index) =>
        insert.run(id, stop.customer_id, index, stop.duration, stop.priority),
      );
      if (!body.active)
        db.prepare(
          "UPDATE plans SET status='draft' WHERE route_id=? AND scheduled_date>=?",
        ).run(id, today());
      return { id };
    });
  };
  app.post("/api/admin/routes", async (request, reply) =>
    reply.code(201).send(saveRoute(request)),
  );
  app.post("/api/admin/routes/:id", async (request) =>
    saveRoute(request, Number(request.params.id)),
  );
  app.post("/api/admin/routes/:id/delete", async (request) => {
    requireAdmin(request);
    const id = Number(request.params.id);
    if (
      !db
        .prepare("SELECT id FROM route_templates WHERE id=? AND archived=0")
        .get(id)
    )
      throw fail(404, "Route not found");
    transaction(db, () => {
      db.prepare(
        "UPDATE route_templates SET archived=1,active=0,version=version+1 WHERE id=?",
      ).run(id);
      db.prepare(
        "UPDATE plans SET status='draft' WHERE route_id=? AND scheduled_date>=?",
      ).run(id, today());
    });
    return { ok: true };
  });
  function progress(date, userId) {
    const params = [date];
    let clause = "p.scheduled_date=?";
    if (userId) {
      clause += " AND p.user_id=?";
      params.push(userId);
    }
    const plans = db
      .prepare(
        `SELECT p.*,u.name AS assignee,(SELECT count(*) FROM stops WHERE plan_id=p.id) AS total,(SELECT count(*) FROM stops WHERE plan_id=p.id AND status='visited') AS visited,(SELECT count(*) FROM stops WHERE plan_id=p.id AND status='pending') AS pending,(SELECT count(*) FROM stops WHERE plan_id=p.id AND status='missed') AS missed,(SELECT count(*) FROM stops WHERE plan_id=p.id AND status='zero_sales') AS zero_sales FROM plans p JOIN users u ON u.id=p.user_id WHERE ${clause} ORDER BY p.id`,
      )
      .all(...params);
    const stops = db
      .prepare(
        `SELECT s.*,c.name,c.code,c.address,c.phone,p.name AS plan_name,p.scheduled_date,u.name AS assignee,(SELECT coalesce(sum(quantity*unit_price_cents),0) FROM orders WHERE stop_id=s.id) AS sales_cents FROM stops s JOIN plans p ON p.id=s.plan_id JOIN customers c ON c.id=s.customer_id JOIN users u ON u.id=p.user_id WHERE ${clause} ORDER BY p.id,s.position`,
      )
      .all(...params);
    return { date, plans, stops };
  }
  app.get("/api/admin/dashboard", async (request) => {
    requireAdmin(request);
    generate();
    const current = progress(today());
    current.plans = current.plans.filter((plan) => plan.status === "active");
    const activeIds = new Set(current.plans.map((plan) => plan.id));
    current.stops = current.stops.filter((stop) => activeIds.has(stop.plan_id));
    return {
      date: today(),
      counts: {
        routes: db
          .prepare("SELECT count(*) AS n FROM route_templates WHERE archived=0")
          .get().n,
        activeRoutes: db
          .prepare(
            "SELECT count(*) AS n FROM route_templates WHERE active=1 AND archived=0",
          )
          .get().n,
        customers: db
          .prepare("SELECT count(*) AS n FROM customers WHERE active=1")
          .get().n,
        salesUsers: db
          .prepare(
            "SELECT count(*) AS n FROM users WHERE role='sales' AND active=1",
          )
          .get().n,
        todayRoutes: current.plans.filter((plan) => plan.status === "active")
          .length,
        pendingVisits: current.stops.filter(
          (stop) =>
            stop.status === "pending" &&
            current.plans.find((plan) => plan.id === stop.plan_id)?.status ===
              "active",
        ).length,
      },
      ...current,
    };
  });
  app.get("/api/admin/progress", async (request) => {
    requireAdmin(request);
    const date = request.query.date || today();
    if (!validDate(date)) throw fail(400, "Choose a valid date");
    if (date >= today()) generate(date);
    return progress(
      date,
      request.query.userId ? Number(request.query.userId) : null,
    );
  });
  app.get("/api/customer-directory", async (request) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    generate();
    return db
      .prepare(
        "SELECT c.id,c.name,c.code,c.address,c.phone,c.zone,c.company_id FROM customers c WHERE c.active=1 AND c.company_id IN (SELECT coalesce(t.company_id,sc.company_id) FROM plans p LEFT JOIN route_templates t ON t.id=p.route_id LEFT JOIN stops s ON s.plan_id=p.id LEFT JOIN customers sc ON sc.id=s.customer_id WHERE p.user_id=? AND p.scheduled_date=? AND p.status='active') AND NOT EXISTS(SELECT 1 FROM stops s JOIN plans p ON p.id=s.plan_id WHERE s.customer_id=c.id AND p.user_id=? AND p.scheduled_date=? AND p.status='active') ORDER BY c.name",
      )
      .all(request.user.id, today(), request.user.id, today());
  });
  app.post("/api/unplanned", async (request, reply) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    const { planId, customerId } = request.body || {};
    if (!Number.isInteger(planId) || !Number.isInteger(customerId))
      throw fail(400, "Choose a valid plan and customer");
    const plan = db
      .prepare(
        "SELECT p.*,coalesce(r.company_id,(SELECT c.company_id FROM stops s JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=p.id LIMIT 1)) AS company_id FROM plans p LEFT JOIN route_templates r ON r.id=p.route_id WHERE p.id=? AND p.user_id=? AND p.scheduled_date=? AND p.status='active'",
      )
      .get(planId, request.user.id, today());
    if (!plan)
      throw fail(403, "Choose one of your active route assignments for today");
    const customer = db
      .prepare(
        "SELECT id FROM customers WHERE id=? AND company_id=? AND active=1",
      )
      .get(customerId, plan.company_id);
    if (!customer)
      throw fail(400, "Choose an active customer from the route company");
    if (
      db
        .prepare("SELECT id FROM stops WHERE plan_id=? AND customer_id=?")
        .get(planId, customerId)
    )
      throw fail(409, "This customer is already in the plan");
    const result = db
      .prepare(
        "INSERT INTO stops(plan_id,customer_id,position,unplanned) VALUES(?,?,(SELECT coalesce(max(position),-1)+1 FROM stops WHERE plan_id=?),1)",
      )
      .run(planId, customerId, planId);
    return reply.code(201).send({ id: Number(result.lastInsertRowid) });
  });
  return { generate };
}
