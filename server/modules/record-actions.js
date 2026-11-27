import { storedSchedule, storedVisitTimes } from "./routes.js";
import { fail, text, validDate, transaction } from "../security.js";

function recordId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
    throw fail(400, "Provide a valid record ID");
  return id;
}

export async function ensureMasterCanDeactivate(db, id) {
  for (const [sql, params] of [
    [
      "SELECT id FROM route_templates WHERE archived=0 AND active=1 AND (company_id=? OR warehouse_id=? OR vehicle_id=? OR role_id=?)",
      [id, id, id, id],
    ],
    ["SELECT id FROM masters WHERE company_id=? AND active=1", [id]],
    [
      "SELECT id FROM customers WHERE active=1 AND (company_id=? OR stockist_id=?)",
      [id, id],
    ],
    ["SELECT id FROM users WHERE active=1 AND employee_role_id=?", [id]],
  ])
    if (await db.prepare(sql).get(...params))
      throw fail(
        409,
        "Deactivate dependent routes, users, customers, and master records first",
      );
}

export function registerRecordActions(
  app,
  { db, requireAdmin, today, validateRoute },
) {
  async function setPlanStatus(id, active) {
    id = recordId(id);
    return transaction(db, async (tx) => {
      const plan = await tx
        .prepare("SELECT * FROM plans WHERE id=? FOR UPDATE")
        .get(id);
      if (!plan) throw fail(404, "Journey Plan not found");
      if (active) {
        if (
          !(await tx
            .prepare(
              "SELECT id FROM users WHERE id=? AND role='sales' AND active=1",
            )
            .get(plan.user_id))
        )
          throw fail(409, "Activate or reassign the salesperson first");
        if (
          plan.route_id &&
          !(await tx
            .prepare(
              "SELECT id FROM route_templates WHERE id=? AND active=1 AND archived=0",
            )
            .get(plan.route_id))
        )
          throw fail(409, "Activate the parent route first");
      }
      await tx
        .prepare("UPDATE plans SET status=?,manually_paused=? WHERE id=?")
        .run(active ? "active" : "draft", active ? 0 : 1, id);
      return { ok: true, active };
    });
  }
  app.post("/api/admin/records/:kind/:id/status", async (request) => {
    requireAdmin(request);
    const id = recordId(request.params.id);
    const active = request.body?.active;
    const kind = request.params.kind;
    if (!Number.isSafeInteger(id) || id < 1 || typeof active !== "boolean")
      throw fail(400, "Provide a record ID and a boolean active status");
    if (kind === "plans") return setPlanStatus(id, active);
    if (!["customers", "users", "masters", "routes"].includes(kind))
      throw fail(400, "Unknown record type");
    const table = kind === "routes" ? "route_templates" : kind;
    const record = await db
      .prepare(
        `SELECT * FROM ${table} WHERE id=?${kind === "routes" ? " AND archived=0" : ""}`,
      )
      .get(id);
    if (!record) throw fail(404, "Record not found");
    if (kind === "routes" && active) {
      await validateRoute(
        {
          ...record,
          active,
          ...storedSchedule(record),
          customers: (
            await db
              .prepare(
                "SELECT * FROM route_customers WHERE route_id=? ORDER BY position",
              )
              .all(id)
          ).map((stop) => ({
            ...stop,
            ...storedSchedule(stop, storedSchedule(record)),
            visit_times: storedVisitTimes(stop),
          })),
        },
        id,
      );
    }
    return transaction(db, async (tx) => {
      if (kind === "masters") {
        if (!active) await ensureMasterCanDeactivate(tx, id);
        else if (
          record.company_id &&
          !(await tx
            .prepare("SELECT id FROM masters WHERE id=? AND active=1")
            .get(record.company_id))
        )
          throw fail(409, "Activate the parent company first");
      }
      if (kind === "users") {
        if (!active && id === request.user.id)
          throw fail(
            400,
            "You cannot deactivate your own administrator account",
          );
        if (
          active &&
          record.employee_role_id &&
          !(await tx
            .prepare("SELECT id FROM masters WHERE id=? AND active=1")
            .get(record.employee_role_id))
        )
          throw fail(409, "Activate the employee role first");
        if (!active)
          await tx.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      }
      if (kind === "customers" && active) {
        for (const parent of [record.company_id, record.stockist_id].filter(
          Boolean,
        ))
          if (
            !(await tx
              .prepare("SELECT id FROM masters WHERE id=? AND active=1")
              .get(parent))
          )
            throw fail(
              409,
              "Activate the customer's company and stockist first",
            );
      }
      const result = await tx
        .prepare(
          `UPDATE ${table} SET active=?${kind === "routes" ? ",version=version+1" : ""} WHERE id=?${kind === "routes" ? " AND version=?" : ""}`,
        )
        .run(
          active ? 1 : 0,
          id,
          ...(kind === "routes" ? [record.version] : []),
        );
      if (!result.changes)
        throw fail(
          409,
          "Record changed on another screen. Refresh and try again.",
        );
      if (kind === "routes" && !active)
        await tx
          .prepare(
            "UPDATE plans SET status='draft' WHERE route_id=? AND scheduled_date>=?",
          )
          .run(id, today());
      return { ok: true, active };
    });
  });
  app.get("/api/admin/plans/:id", async (request) => {
    requireAdmin(request);
    const id = recordId(request.params.id);
    const plan = await db
      .prepare(
        "SELECT p.*,u.name AS assignee FROM plans p JOIN users u ON u.id=p.user_id WHERE p.id=?",
      )
      .get(id);
    if (!plan) throw fail(404, "Journey Plan not found");
    const stops = await db
      .prepare(
        "SELECT s.*,c.name,c.code,c.address,c.phone FROM stops s JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=? ORDER BY s.position",
      )
      .all(plan.id);
    const orders = await db
      .prepare(
        "SELECT o.*,c.name AS customer FROM orders o JOIN stops s ON s.id=o.stop_id JOIN customers c ON c.id=s.customer_id WHERE s.plan_id=? ORDER BY o.id",
      )
      .all(plan.id);
    return { ...plan, stops, orders };
  });
  app.post("/api/admin/plans/:id", async (request) => {
    requireAdmin(request);
    const id = recordId(request.params.id);
    const { name, date, userId, customerIds } = request.body || {};
    if (
      !text(name, 100) ||
      !validDate(date) ||
      !Number.isInteger(userId) ||
      !Array.isArray(customerIds) ||
      customerIds.length > 200 ||
      !customerIds.every(Number.isInteger) ||
      new Set(customerIds).size !== customerIds.length
    )
      throw fail(
        400,
        "Provide a name, valid date, salesperson and distinct customers",
      );
    return transaction(db, async (tx) => {
      const plan = await tx
        .prepare("SELECT * FROM plans WHERE id=? FOR UPDATE")
        .get(id);
      if (!plan) throw fail(404, "Journey Plan not found");
      if (plan.route_id)
        throw fail(409, "Edit the parent route to change a generated plan");
      const stops = await tx
        .prepare("SELECT * FROM stops WHERE plan_id=? ORDER BY position")
        .all(plan.id);
      const changed =
        date !== plan.scheduled_date ||
        userId !== plan.user_id ||
        JSON.stringify(customerIds) !==
          JSON.stringify(stops.map((stop) => stop.customer_id));
      if (changed && stops.some((stop) => stop.version > 0))
        throw fail(
          409,
          "Visits have already been recorded. Only the plan name can change; visit history is preserved.",
        );
      if (changed) {
        if (
          !(await tx
            .prepare(
              "SELECT id FROM users WHERE id=? AND role='sales' AND active=1",
            )
            .get(userId))
        )
          throw fail(400, "Choose an active salesperson");
        for (const id of customerIds)
          if (
            !(await tx
              .prepare("SELECT id FROM customers WHERE id=? AND active=1")
              .get(id))
          )
            throw fail(400, "Choose active customers");
        // Replacing unused stops is safe; recorded visits are rejected above.
        await tx.prepare("DELETE FROM stops WHERE plan_id=?").run(plan.id);
        for (const [position, id] of customerIds.entries())
          await tx
            .prepare(
              "INSERT INTO stops(plan_id,customer_id,position) VALUES(?,?,?)",
            )
            .run(plan.id, id, position);
      }
      await tx
        .prepare(
          "UPDATE plans SET name=?,scheduled_date=?,user_id=? WHERE id=?",
        )
        .run(name.trim(), date, userId, plan.id);
      return { id: plan.id };
    });
  });
  return { setPlanStatus };
}
