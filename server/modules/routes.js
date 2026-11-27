import {
  normalizeVisitSchedule,
  isVisitDue,
  representativeDates,
  scheduleSummary,
  normalizeVisitTimes,
  buildVisitTimeline,
} from "../../shared/visit-schedule.js";
import { fail, text, validDate, transaction } from "../security.js";

export const minuteOf = (time) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const timeOf = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function storedSchedule(record, fallback) {
  const value = {
    ...record,
    weekdays:
      typeof record.weekdays === "string"
        ? JSON.parse(record.weekdays)
        : record.weekdays,
    month_dates:
      typeof record.month_dates === "string"
        ? JSON.parse(record.month_dates)
        : record.month_dates,
  };
  return normalizeVisitSchedule(value, fallback);
}

export function storedVisitTimes(stop) {
  return typeof stop.visit_times === "string"
    ? JSON.parse(stop.visit_times)
    : stop.visit_times || {};
}

export function registerRoutes(app, { db, requireAdmin, today }) {
  const masters = async (id, kind, companyId) => {
    const record =
      Number.isInteger(id) &&
      (await db
        .prepare("SELECT * FROM masters WHERE id=? AND kind=? AND active=1")
        .get(id, kind));
    if (!record || (companyId && record.company_id !== companyId))
      throw fail(400, `Choose a valid ${kind} for the selected company`);
    return record;
  };
  async function routeData(body, id) {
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
      !["daily", "weekly", "monthly"].includes(body.frequency) ||
      typeof body.start_time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.start_time) ||
      typeof body.active !== "boolean"
    )
      throw fail(400, "Choose a frequency, start time, and active status");
    const location = {};
    for (const key of ["country", "state", "city"]) {
      const value = body[key] ?? "";
      if (typeof value !== "string" || value.length > 100)
        throw fail(400, `Provide a valid route ${key}`);
      location[key] = value.trim();
    }
    body = { ...body, ...location };
    await masters(body.company_id, "company");
    await masters(body.role_id, "role");
    if (body.warehouse_id)
      await masters(body.warehouse_id, "warehouse", body.company_id);
    if (body.vehicle_id)
      await masters(body.vehicle_id, "vehicle", body.company_id);
    const user = await db
      .prepare("SELECT * FROM users WHERE id=? AND active=1 AND role='sales'")
      .get(body.user_id);
    if (!user || user.employee_role_id !== body.role_id)
      throw fail(
        400,
        "Choose an active salesperson matching the assignment role",
      );
    let baseSchedule;
    try {
      baseSchedule = normalizeVisitSchedule(body);
    } catch (error) {
      throw fail(400, error.message);
    }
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
    try {
      body = {
        ...body,
        ...baseSchedule,
        customers: body.customers.map((stop) => ({
          ...stop,
          ...normalizeVisitSchedule(stop, baseSchedule),
          visit_times: normalizeVisitTimes(
            stop.visit_times,
            normalizeVisitSchedule(stop, baseSchedule),
          ),
        })),
      };
    } catch (error) {
      throw fail(400, error.message);
    }

    for (const stop of body.customers) {
      const customer =
        Number.isInteger(stop.customer_id) &&
        (await db
          .prepare("SELECT * FROM customers WHERE id=? AND active=1")
          .get(stop.customer_id));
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
    }
    for (const date of representativeDates(body.valid_from, body.valid_to)) {
      const timeline = buildVisitTimeline(
        body.customers,
        date,
        body.start_time,
      );
      if (timeline.errors.length) throw fail(400, timeline.errors[0]);
    }
    if (
      await db
        .prepare(
          "SELECT id FROM route_templates WHERE lower(code)=lower(?) AND id<>?",
        )
        .get(body.code.trim(), id || 0)
    )
      throw fail(409, "Route code already exists");
    if (body.active && body.customers.length) {
      const peers = await db
        .prepare(
          "SELECT r.*,coalesce((SELECT sum(duration) FROM route_customers WHERE route_id=r.id),0) AS minutes FROM route_templates r WHERE r.user_id=? AND r.active=1 AND r.archived=0 AND r.id<>? AND r.valid_from<=? AND r.valid_to>=?",
        )
        .all(body.user_id, id || 0, body.valid_to, body.valid_from);
      for (const peer of peers) {
        const first =
          body.valid_from > peer.valid_from ? body.valid_from : peer.valid_from;
        const last =
          body.valid_to < peer.valid_to ? body.valid_to : peer.valid_to;
        const peerSchedule = storedSchedule(peer);
        const peerStops = (
          await db
            .prepare(
              "SELECT * FROM route_customers WHERE route_id=? ORDER BY position",
            )
            .all(peer.id)
        ).map((stop) => ({
          ...stop,
          ...storedSchedule(stop, peerSchedule),
          visit_times: storedVisitTimes(stop),
        }));
        for (const date of representativeDates(first, last)) {
          const own = buildVisitTimeline(
            body.customers,
            date,
            body.start_time,
          ).visits;
          const other = buildVisitTimeline(
            peerStops,
            date,
            peer.start_time,
          ).visits;
          if (
            own.some((visit) =>
              other.some(
                (peerVisit) =>
                  visit.startMinute < peerVisit.endMinute &&
                  visit.endMinute > peerVisit.startMinute,
              ),
            )
          )
            throw fail(
              409,
              `Schedule overlaps ${peer.name} for this salesperson on ${date}`,
            );
        }
      }
    }
    return body;
  }
  async function generate(date = today()) {
    // A template's validity and employee status also apply to previously previewed dates.
    await db
      .prepare(
        "UPDATE plans SET status='draft' WHERE route_id IS NOT NULL AND scheduled_date=? AND route_id NOT IN (SELECT r.id FROM route_templates r JOIN users u ON u.id=r.user_id WHERE r.active=1 AND r.archived=0 AND u.active=1 AND u.role='sales' AND r.valid_from<=? AND r.valid_to>=?)",
      )
      .run(date, date, date);
    const routes = await db
      .prepare(
        "SELECT r.* FROM route_templates r JOIN users u ON u.id=r.user_id WHERE r.active=1 AND r.archived=0 AND u.active=1 AND u.role='sales' AND r.valid_from<=? AND r.valid_to>=?",
      )
      .all(date, date);
    for (const candidate of routes) {
      await transaction(db, async (tx) => {
        // Serializing generation per route protects the route/date uniqueness boundary.
        const route = await tx
          .prepare("SELECT * FROM route_templates WHERE id=? FOR UPDATE")
          .get(candidate.id);
        if (
          !route.active ||
          route.archived ||
          date < route.valid_from ||
          date > route.valid_to
        )
          return;
        let plan = await tx
          .prepare("SELECT * FROM plans WHERE route_id=? AND scheduled_date=?")
          .get(route.id, date);
        if (plan?.manually_paused) return;
        const frozen =
          plan &&
          (date < today() ||
            (date === today() &&
              (!plan.generated_on || plan.generated_on === today()))) &&
          (plan.status === "active" ||
            Boolean(
              await tx
                .prepare("SELECT id FROM stops WHERE plan_id=? LIMIT 1")
                .get(plan.id),
            ));
        if (frozen) {
          if (date >= today() && plan.status !== "active")
            await tx
              .prepare("UPDATE plans SET status='active' WHERE id=?")
              .run(plan.id);
          return;
        }
        const base = storedSchedule(route);
        const customers = (
          await tx
            .prepare(
              "SELECT rc.* FROM route_customers rc JOIN customers c ON c.id=rc.customer_id WHERE rc.route_id=? AND c.active=1 ORDER BY rc.position",
            )
            .all(route.id)
        ).map((stop) => ({
          ...stop,
          ...storedSchedule(stop, base),
          visit_times: storedVisitTimes(stop),
        }));
        const due = customers.filter((stop) => isVisitDue(stop, date));
        const eligible =
          due.length > 0 || (!customers.length && isVisitDue(base, date));
        if (
          plan &&
          (await tx
            .prepare("SELECT id FROM stops WHERE plan_id=? AND version>0")
            .get(plan.id))
        )
          return;
        if (!eligible) {
          if (plan) {
            await tx.prepare("DELETE FROM stops WHERE plan_id=?").run(plan.id);
            await tx
              .prepare(
                "UPDATE plans SET status='draft',route_version=?,generated_on=? WHERE id=?",
              )
              .run(route.version, today(), plan.id);
          }
          return;
        }
        if (plan?.route_version === route.version) {
          if (plan.status !== "active")
            await tx
              .prepare("UPDATE plans SET status='active' WHERE id=?")
              .run(plan.id);
          return;
        }
        if (plan) {
          await tx.prepare("DELETE FROM stops WHERE plan_id=?").run(plan.id);
          await tx
            .prepare(
              "UPDATE plans SET name=?,user_id=?,status='active',route_version=?,generated_on=? WHERE id=?",
            )
            .run(route.name, route.user_id, route.version, today(), plan.id);
        } else {
          const admin = await tx
            .prepare(
              "SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1",
            )
            .get();
          const result = await tx
            .prepare(
              "INSERT INTO plans(name,scheduled_date,user_id,status,created_by,route_id,route_version,generated_on) VALUES(?,?,?,'active',?,?,?,?) RETURNING id",
            )
            .run(
              route.name,
              date,
              route.user_id,
              admin.id,
              route.id,
              route.version,
              today(),
            );
          plan = { id: Number(result.lastInsertRowid) };
        }
        const timeline = buildVisitTimeline(due, date, route.start_time);
        if (timeline.errors.length) throw fail(409, timeline.errors[0]);
        for (const [position, stop] of timeline.visits.entries()) {
          await tx
            .prepare(
              "INSERT INTO stops(plan_id,customer_id,position,duration,priority,scheduled_time,visit_frequency) VALUES(?,?,?,?,?,?,?) ON CONFLICT(plan_id,customer_id) DO NOTHING",
            )
            .run(
              plan.id,
              stop.customer_id,
              position,
              stop.duration,
              stop.priority,
              stop.time,
              scheduleSummary(stop),
            );
        }
      });
    }
  }
  app.get("/api/admin/routes", async (request) => {
    requireAdmin(request);
    const routes = await db
      .prepare(
        "SELECT r.*,c.name AS company_name,w.name AS warehouse_name,v.name AS vehicle_name,u.name AS assignee,m.name AS role_name,(SELECT count(*)::int FROM route_customers rc WHERE rc.route_id=r.id) AS customer_count FROM route_templates r JOIN masters c ON c.id=r.company_id LEFT JOIN masters w ON w.id=r.warehouse_id LEFT JOIN masters v ON v.id=r.vehicle_id JOIN users u ON u.id=r.user_id JOIN masters m ON m.id=r.role_id WHERE r.archived=0 ORDER BY r.id DESC",
      )
      .all();
    return Promise.all(
      routes.map(async (route) => ({
        ...route,
        ...storedSchedule(route),
        customers: (
          await db
            .prepare(
              "SELECT * FROM route_customers WHERE route_id=? ORDER BY position",
            )
            .all(route.id)
        ).map((stop) => ({
          ...stop,
          ...storedSchedule(stop, storedSchedule(route)),
          visit_times: storedVisitTimes(stop),
        })),
      })),
    );
  });
  const saveRoute = async (request, id) => {
    requireAdmin(request);
    const body = await routeData(request.body || {}, id);
    if (id) {
      const old = await db
        .prepare("SELECT * FROM route_templates WHERE id=? AND archived=0")
        .get(id);
      if (!old) throw fail(404, "Route not found");
      if (old.version !== body.version)
        throw fail(
          409,
          "Route changed on another screen. Reload before editing.",
        );
    }
    return transaction(db, async (tx) => {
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
        body.country,
        body.state,
        body.city,
        body.frequency,
        JSON.stringify(body.weekdays),
        body.start_time,
        JSON.stringify(body.month_dates),
      ];
      if (id) {
        await tx
          .prepare(
            "UPDATE route_templates SET name=?,code=?,company_id=?,warehouse_id=?,vehicle_id=?,role_id=?,user_id=?,valid_from=?,valid_to=?,active=?,country=?,state=?,city=?,frequency=?,weekdays=?,start_time=?,month_dates=?,version=version+1 WHERE id=?",
          )
          .run(...values, id);
        await tx
          .prepare("DELETE FROM route_customers WHERE route_id=?")
          .run(id);
      } else
        id = Number(
          (
            await tx
              .prepare(
                "INSERT INTO route_templates(name,code,company_id,warehouse_id,vehicle_id,role_id,user_id,valid_from,valid_to,active,country,state,city,frequency,weekdays,start_time,month_dates) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
              )
              .run(...values)
          ).lastInsertRowid,
        );
      const insert = tx.prepare(
        "INSERT INTO route_customers(route_id,customer_id,position,duration,priority,frequency,weekdays,month_dates,visit_times) VALUES(?,?,?,?,?,?,?,?,?)",
      );
      for (const [index, stop] of body.customers.entries())
        await insert.run(
          id,
          stop.customer_id,
          index,
          stop.duration,
          stop.priority,
          stop.frequency,
          JSON.stringify(stop.weekdays),
          JSON.stringify(stop.month_dates),
          JSON.stringify(stop.visit_times),
        );
      if (!body.active)
        await tx
          .prepare(
            "UPDATE plans SET status='draft' WHERE route_id=? AND scheduled_date>=?",
          )
          .run(id, today());
      return { id };
    });
  };
  app.post("/api/admin/routes", async (request, reply) =>
    reply.code(201).send(await saveRoute(request)),
  );
  app.post("/api/admin/routes/:id", async (request) =>
    saveRoute(request, Number(request.params.id)),
  );
  app.post("/api/admin/routes/:id/delete", async (request) => {
    requireAdmin(request);
    const id = Number(request.params.id);
    if (
      !(await db
        .prepare("SELECT id FROM route_templates WHERE id=? AND archived=0")
        .get(id))
    )
      throw fail(404, "Route not found");
    await transaction(db, async (tx) => {
      await tx
        .prepare(
          "UPDATE route_templates SET archived=1,active=0,version=version+1 WHERE id=?",
        )
        .run(id);
      await tx
        .prepare(
          "UPDATE plans SET status='draft' WHERE route_id=? AND scheduled_date>=?",
        )
        .run(id, today());
    });
    return { ok: true };
  });
  async function progress(date, userId, filters = {}) {
    const toDate = filters.toDate || date;
    const params = [date, toDate];
    let clause = "p.scheduled_date BETWEEN ? AND ?";
    for (const [column, value] of [
      ["p.user_id", userId],
      ["p.route_id", filters.routeId],
      ["p.id", filters.planId],
    ]) {
      if (value) {
        clause += ` AND ${column}=?`;
        params.push(value);
      }
    }
    const frequency =
      "lower(split_part(coalesce(nullif(s.visit_frequency,''),c.visit_frequency),' ',1))";
    let stopClause = clause;
    const stopParams = [...params];
    if (filters.search) {
      // Literal substring search: %, _ and backslash are ordinary customer text.
      stopClause +=
        " AND (strpos(lower(c.name),lower(?))>0 OR strpos(lower(c.code),lower(?))>0)";
      stopParams.push(filters.search, filters.search);
    }
    if (filters.frequency) {
      stopClause += ` AND ${frequency}=?`;
      stopParams.push(filters.frequency);
    }
    if (filters.status) {
      stopClause +=
        filters.status === "unplanned"
          ? " AND s.unplanned=1"
          : " AND s.status=?";
      if (filters.status !== "unplanned") stopParams.push(filters.status);
    }
    const plans = await db
      .prepare(
        `SELECT p.*,u.name AS assignee,(SELECT count(*)::int FROM stops WHERE plan_id=p.id) AS total,(SELECT count(*)::int FROM stops WHERE plan_id=p.id AND status='visited') AS visited,(SELECT count(*)::int FROM stops WHERE plan_id=p.id AND status='pending') AS pending,(SELECT count(*)::int FROM stops WHERE plan_id=p.id AND status='missed') AS missed,(SELECT count(*)::int FROM stops WHERE plan_id=p.id AND status='zero_sales') AS zero_sales FROM plans p JOIN users u ON u.id=p.user_id WHERE ${clause} ORDER BY p.id`,
      )
      .all(...params);
    const stops = await db
      .prepare(
        `SELECT s.*,c.name,c.code,c.address,c.phone,p.name AS plan_name,p.scheduled_date,p.route_id,u.name AS assignee,r.name AS route_name,r.code AS route_code,
        ${frequency} AS frequency,coalesce(nullif(s.visit_frequency,''),c.visit_frequency) AS visit_frequency,
        (SELECT coalesce(sum(quantity::bigint*unit_price_cents),0)::bigint FROM orders WHERE stop_id=s.id) AS sales_cents,
        (SELECT coalesce(json_agg(o ORDER BY o.id),'[]'::json) FROM orders o WHERE o.stop_id=s.id) AS orders
        FROM stops s JOIN plans p ON p.id=s.plan_id JOIN customers c ON c.id=s.customer_id JOIN users u ON u.id=p.user_id LEFT JOIN route_templates r ON r.id=p.route_id WHERE ${stopClause} ORDER BY p.scheduled_date,p.id,s.position`,
      )
      .all(...stopParams);
    const summary = {
      total: stops.length,
      visited: 0,
      pending: 0,
      missed: 0,
      zero_sales: 0,
      sales_cents: 0,
      completed: 0,
      completion_percent: 0,
    };
    const grouped = new Map();
    for (const stop of stops) {
      stop.sales_cents = Number(stop.sales_cents);
      summary[stop.status]++;
      summary.sales_cents += stop.sales_cents;
      const group = grouped.get(stop.plan_id) || {
        total: 0,
        visited: 0,
        pending: 0,
        missed: 0,
        zero_sales: 0,
      };
      group.total++;
      group[stop.status]++;
      grouped.set(stop.plan_id, group);
    }
    summary.completed = summary.visited + summary.zero_sales;
    summary.completion_percent = summary.total
      ? Math.round((100 * summary.completed) / summary.total)
      : 0;
    const filteredPlans = plans
      .filter(
        (plan) =>
          grouped.has(plan.id) ||
          (!filters.search &&
            !filters.status &&
            !filters.frequency &&
            plan.total === 0),
      )
      .map((plan) => ({ ...plan, ...(grouped.get(plan.id) || {}) }));
    return {
      date,
      fromDate: date,
      toDate,
      plans: filteredPlans,
      stops,
      summary,
    };
  }
  app.get("/api/admin/dashboard", async (request) => {
    requireAdmin(request);
    await generate();
    const current = await progress(today());
    current.plans = current.plans.filter((plan) => plan.status === "active");
    const activeIds = new Set(current.plans.map((plan) => plan.id));
    current.stops = current.stops.filter((stop) => activeIds.has(stop.plan_id));
    return {
      date: today(),
      counts: {
        routes: (
          await db
            .prepare(
              "SELECT count(*)::int AS n FROM route_templates WHERE archived=0",
            )
            .get()
        ).n,
        activeRoutes: (
          await db
            .prepare(
              "SELECT count(*)::int AS n FROM route_templates WHERE active=1 AND archived=0",
            )
            .get()
        ).n,
        customers: (
          await db
            .prepare("SELECT count(*)::int AS n FROM customers WHERE active=1")
            .get()
        ).n,
        salesUsers: (
          await db
            .prepare(
              "SELECT count(*)::int AS n FROM users WHERE role='sales' AND active=1",
            )
            .get()
        ).n,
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
    const q = request.query;
    for (const key of [
      "date",
      "fromDate",
      "toDate",
      "search",
      "routeId",
      "userId",
      "planId",
      "frequency",
      "status",
    ])
      if (q[key] !== undefined && typeof q[key] !== "string")
        throw fail(400, "Choose one value for each report filter");
    const date = q.fromDate || q.date || today();
    const toDate = q.toDate || date;
    if (!validDate(date) || !validDate(toDate) || date > toDate)
      throw fail(
        400,
        "Choose a valid From Date and To Date in chronological order",
      );
    for (const key of ["userId", "routeId", "planId"])
      if (
        q[key] &&
        (!/^\d+$/.test(q[key]) ||
          !Number.isSafeInteger(Number(q[key])) ||
          Number(q[key]) < 1)
      )
        throw fail(400, "Choose valid report filters");
    if (q.frequency && !["daily", "weekly", "monthly"].includes(q.frequency))
      throw fail(400, "Choose Daily, Weekly or Monthly frequency");
    if (
      q.status &&
      !["pending", "visited", "missed", "zero_sales", "unplanned"].includes(
        q.status,
      )
    )
      throw fail(400, "Choose a valid visit outcome");
    if (q.search && q.search.length > 150)
      throw fail(400, "Search must be 150 characters or fewer");
    // Preserve single-date preview behavior; range monitoring generates only today's eligible assignment.
    if (date === toDate && date >= today()) await generate(date);
    else if (date <= today() && toDate >= today()) await generate();
    const result = await progress(date, q.userId ? Number(q.userId) : null, {
      toDate,
      routeId: q.routeId ? Number(q.routeId) : null,
      planId: q.planId ? Number(q.planId) : null,
      search: q.search?.trim(),
      frequency: q.frequency,
      status: q.status,
    });
    result.planOptions = await db
      .prepare(
        `SELECT p.id,p.name,p.scheduled_date,p.route_id,u.name AS assignee,r.name AS route_name,r.code AS route_code FROM plans p JOIN users u ON u.id=p.user_id LEFT JOIN route_templates r ON r.id=p.route_id WHERE p.scheduled_date BETWEEN ? AND ? ORDER BY p.scheduled_date DESC,p.id`,
      )
      .all(date, toDate);
    return result;
  });
  app.get("/api/customer-directory", async (request) => {
    if (request.user.role !== "sales")
      throw fail(403, "Salesperson access required");
    await generate();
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
    const plan = await db
      .prepare(
        "SELECT p.*,coalesce(r.company_id,(SELECT c.company_id FROM stops s JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=p.id LIMIT 1)) AS company_id FROM plans p LEFT JOIN route_templates r ON r.id=p.route_id WHERE p.id=? AND p.user_id=? AND p.scheduled_date=? AND p.status='active'",
      )
      .get(planId, request.user.id, today());
    if (!plan)
      throw fail(403, "Choose one of your active route assignments for today");
    const customer = await db
      .prepare(
        "SELECT id FROM customers WHERE id=? AND company_id=? AND active=1",
      )
      .get(customerId, plan.company_id);
    if (!customer)
      throw fail(400, "Choose an active customer from the route company");
    if (
      await db
        .prepare("SELECT id FROM stops WHERE plan_id=? AND customer_id=?")
        .get(planId, customerId)
    )
      throw fail(409, "This customer is already in the plan");
    const result = await db
      .prepare(
        "INSERT INTO stops(plan_id,customer_id,position,unplanned) VALUES(?,?,(SELECT coalesce(max(position),-1)+1 FROM stops WHERE plan_id=?),1) RETURNING id",
      )
      .run(planId, customerId, planId);
    return reply.code(201).send({ id: Number(result.lastInsertRowid) });
  });
  return { generate, validateRoute: routeData };
}
