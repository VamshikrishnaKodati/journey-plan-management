import Papa from "papaparse";
import { fail, text, passwordHash, transaction } from "../security.js";

export const customerFields = [
  "name",
  "code",
  "address",
  "phone",
  "zone",
  "route",
  "company_id",
  "stockist_id",
  "sector",
  "town",
  "dealer_category",
  "shop_category",
  "visit_frequency",
  "latitude",
  "longitude",
  "active",
];
export function registerCatalog(app, { db, requireAdmin }) {
  const ref = (id, kind, companyId) => {
    if (id == null || id === "") return null;
    const row =
      Number.isInteger(Number(id)) &&
      db
        .prepare("SELECT * FROM masters WHERE id=? AND kind=? AND active=1")
        .get(Number(id), kind);
    if (!row || (companyId && row.company_id !== companyId))
      throw fail(400, `Choose a valid ${kind} for this company`);
    return row.id;
  };
  function customer(body) {
    for (const key of ["name", "code", "address", "phone"])
      if (!text(body[key], key === "address" ? 500 : 100))
        throw fail(400, `Customer ${key} is required`);
    const data = Object.fromEntries(
      customerFields.map((key) => [key, String(body[key] ?? "").trim()]),
    );
    if (!/^[+\d][\d\s()-]{5,24}$/.test(data.phone))
      throw fail(400, "Enter a valid contact number");
    for (const key of [
      "zone",
      "route",
      "sector",
      "town",
      "dealer_category",
      "shop_category",
      "visit_frequency",
    ])
      if (data[key].length > 150) throw fail(400, `${key} is too long`);
    const namedRef = (id, name, kind, companyId) => {
      if ((id == null || id === "") && name) {
        if (!text(name, 100)) throw fail(400, `Invalid ${kind} name`);
        const found = companyId
          ? db
              .prepare(
                "SELECT id FROM masters WHERE kind=? AND lower(name)=lower(?) AND company_id=?",
              )
              .get(kind, name.trim(), companyId)
          : db
              .prepare(
                "SELECT id FROM masters WHERE kind=? AND lower(name)=lower(?)",
              )
              .get(kind, name.trim());
        if (!found) throw fail(400, `Unknown ${kind}: ${name}`);
        id = found.id;
      }
      return ref(id, kind, companyId);
    };
    data.company_id = namedRef(body.company_id, body.company_name, "company");
    data.stockist_id = namedRef(
      body.stockist_id,
      body.stockist_name,
      "stockist",
      data.company_id,
    );
    if (data.stockist_id && !data.company_id)
      throw fail(400, "Choose a company before assigning a stockist");
    data.active = [false, 0, "0", "false"].includes(body.active) ? 0 : 1;
    for (const [key, limit] of [
      ["latitude", 90],
      ["longitude", 180],
    ]) {
      data[key] =
        body[key] == null || body[key] === "" ? null : Number(body[key]);
      if (
        data[key] !== null &&
        (!Number.isFinite(data[key]) || Math.abs(data[key]) > limit)
      )
        throw fail(400, `Invalid ${key}`);
    }
    if ((data.latitude === null) !== (data.longitude === null))
      throw fail(
        400,
        "Provide both latitude and longitude, or leave both blank",
      );
    return data;
  }
  function saveCustomer(body, id) {
    const data = customer(body);
    if (
      db
        .prepare(
          "SELECT id FROM customers WHERE lower(code)=lower(?) AND id<>?",
        )
        .get(data.code, id || 0)
    )
      throw fail(409, "Customer code already exists");
    if (id) {
      if (!db.prepare("SELECT id FROM customers WHERE id=?").get(id))
        throw fail(404, "Customer not found");
      if (
        db
          .prepare(
            "SELECT r.id FROM route_templates r JOIN route_customers rc ON rc.route_id=r.id WHERE rc.customer_id=? AND r.archived=0 AND r.active=1 AND r.company_id<>?",
          )
          .get(id, data.company_id || 0)
      )
        throw fail(
          409,
          "Remove this customer from active routes before changing company",
        );
      db.prepare(
        `UPDATE customers SET ${customerFields.map((key) => `${key}=?`).join(",")} WHERE id=?`,
      ).run(...customerFields.map((key) => data[key]), id);
      return Number(id);
    }
    return Number(
      db
        .prepare(
          `INSERT INTO customers(${customerFields.join(",")}) VALUES(${customerFields.map(() => "?").join(",")})`,
        )
        .run(...customerFields.map((key) => data[key])).lastInsertRowid,
    );
  }
  app.get("/api/admin/catalog", async (request) => {
    requireAdmin(request);
    return {
      masters: db
        .prepare(
          "SELECT m.*,c.name AS company_name FROM masters m LEFT JOIN masters c ON c.id=m.company_id ORDER BY m.kind,m.name",
        )
        .all(),
      customers: db
        .prepare(
          "SELECT c.*,m.name AS company_name,s.name AS stockist_name FROM customers c LEFT JOIN masters m ON m.id=c.company_id LEFT JOIN masters s ON s.id=c.stockist_id ORDER BY c.name",
        )
        .all(),
      users: db
        .prepare(
          "SELECT u.id,u.name,u.username,u.role,u.active,u.employee_role_id,m.name AS employee_role FROM users u LEFT JOIN masters m ON m.id=u.employee_role_id ORDER BY u.name",
        )
        .all(),
    };
  });
  app.post("/api/admin/customers", async (request, reply) => {
    requireAdmin(request);
    return reply.code(201).send({ id: saveCustomer(request.body || {}) });
  });
  app.post("/api/admin/customers/:id", async (request) => {
    requireAdmin(request);
    return { id: saveCustomer(request.body || {}, Number(request.params.id)) };
  });
  app.post("/api/admin/masters", async (request, reply) => {
    requireAdmin(request);
    const body = request.body || {};
    if (
      !["company", "warehouse", "vehicle", "role", "stockist"].includes(
        body.kind,
      ) ||
      !text(body.name, 100)
    )
      throw fail(400, "Select a master type and enter a name");
    const companyId = ["warehouse", "vehicle", "stockist"].includes(body.kind)
      ? ref(body.company_id, "company")
      : null;
    if (["warehouse", "vehicle", "stockist"].includes(body.kind) && !companyId)
      throw fail(400, "Company is required");
    const id = body.id ? Number(body.id) : null;
    if (
      db
        .prepare(
          "SELECT id FROM masters WHERE kind=? AND lower(name)=lower(?) AND coalesce(company_id,0)=? AND id<>?",
        )
        .get(body.kind, body.name.trim(), companyId || 0, id || 0)
    )
      throw fail(409, "This master record already exists");
    if (id) {
      const old = db.prepare("SELECT * FROM masters WHERE id=?").get(id);
      if (!old || old.kind !== body.kind || old.company_id !== companyId)
        throw fail(
          400,
          "Master type and company cannot be changed; create a new record",
        );
      const active = body.active === false ? 0 : 1;
      if (
        !active &&
        (db
          .prepare(
            "SELECT id FROM route_templates WHERE archived=0 AND active=1 AND (company_id=? OR warehouse_id=? OR vehicle_id=? OR role_id=?)",
          )
          .get(id, id, id, id) ||
          db
            .prepare("SELECT id FROM masters WHERE company_id=? AND active=1")
            .get(id) ||
          db
            .prepare(
              "SELECT id FROM customers WHERE active=1 AND (company_id=? OR stockist_id=?)",
            )
            .get(id, id) ||
          db
            .prepare(
              "SELECT id FROM users WHERE active=1 AND employee_role_id=?",
            )
            .get(id))
      )
        throw fail(
          409,
          "Deactivate dependent routes, users, customers, and master records first",
        );
      db.prepare("UPDATE masters SET name=?,active=? WHERE id=?").run(
        body.name.trim(),
        active,
        id,
      );
      return { id };
    }
    return reply.code(201).send({
      id: Number(
        db
          .prepare("INSERT INTO masters(kind,name,company_id) VALUES(?,?,?)")
          .run(body.kind, body.name.trim(), companyId).lastInsertRowid,
      ),
    });
  });
  app.post("/api/admin/users", async (request, reply) => {
    requireAdmin(request);
    const body = request.body || {};
    const id = body.id ? Number(body.id) : null;
    if (
      !text(body.name, 100) ||
      !text(body.username, 100) ||
      !["admin", "sales"].includes(body.role)
    )
      throw fail(400, "Name, username, and valid access role are required");
    if (!/^[A-Za-z0-9_.-]{3,100}$/.test(body.username))
      throw fail(
        400,
        "Username needs at least 3 letters, numbers, dots, underscores or hyphens",
      );
    if (
      (!id || body.password) &&
      (!text(body.password, 200) || body.password.length < 10)
    )
      throw fail(400, "Password must contain at least 10 characters");
    if (
      db
        .prepare(
          "SELECT id FROM users WHERE lower(username)=lower(?) AND id<>?",
        )
        .get(body.username, id || 0)
    )
      throw fail(409, "Username already exists");
    const active = body.active === false ? 0 : 1;
    const employeeRole =
      body.role === "sales" ? ref(body.employee_role_id, "role") : null;
    if (body.role === "sales" && !employeeRole)
      throw fail(400, "Choose an employee role for the salesperson");
    if (id === request.user.id && (!active || body.role !== "admin"))
      throw fail(
        400,
        "You cannot deactivate or demote your own administrator account",
      );
    if (id) {
      const old = db.prepare("SELECT * FROM users WHERE id=?").get(id);
      if (!old) throw fail(404, "User not found");
      if (
        body.role !== "sales" &&
        db
          .prepare(
            "SELECT id FROM route_templates WHERE user_id=? AND active=1 AND archived=0",
          )
          .get(id)
      )
        throw fail(
          409,
          "Reassign active routes before changing this user to administrator",
        );
      if (
        body.role === "sales" &&
        db
          .prepare(
            "SELECT id FROM route_templates WHERE user_id=? AND active=1 AND archived=0 AND role_id<>?",
          )
          .get(id, employeeRole)
      )
        throw fail(
          409,
          "Reassign active routes before changing the employee role",
        );
      transaction(db, () => {
        db.prepare(
          "UPDATE users SET name=?,username=?,role=?,active=?,employee_role_id=? WHERE id=?",
        ).run(
          body.name.trim(),
          body.username.trim(),
          body.role,
          active,
          employeeRole,
          id,
        );
        if (body.password)
          db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
            passwordHash(body.password),
            id,
          );
        if (!active || body.password || body.role !== old.role)
          db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      });
      return { id };
    }
    return reply.code(201).send({
      id: Number(
        db
          .prepare(
            "INSERT INTO users(name,username,role,password_hash,active,employee_role_id) VALUES(?,?,?,?,?,?)",
          )
          .run(
            body.name.trim(),
            body.username.trim(),
            body.role,
            passwordHash(body.password),
            active,
            employeeRole,
          ).lastInsertRowid,
      ),
    });
  });
  app.get("/api/admin/customers/export", async (request, reply) => {
    requireAdmin(request);
    const rows = db
      .prepare(
        `SELECT ${customerFields.map((field) => `c.${field}`).join(",")},m.name AS company_name,s.name AS stockist_name FROM customers c LEFT JOIN masters m ON m.id=c.company_id LEFT JOIN masters s ON s.id=c.stockist_id ORDER BY c.name`,
      )
      .all();
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="customers.csv"')
      .send(
        Papa.unparse(rows, {
          columns: [...customerFields, "company_name", "stockist_name"],
          escapeFormulae: true,
        }),
      );
  });
  app.post(
    "/api/admin/customers/import",
    { bodyLimit: 2 * 1024 * 1024 },
    async (request) => {
      requireAdmin(request);
      const body = request.body || {};
      if (typeof body.csv !== "string" || body.csv.length > 1000000)
        throw fail(400, "Provide a CSV file up to 1 MB");
      const parsed = Papa.parse(body.csv.replace(/^\uFEFF/, ""), {
        header: true,
        skipEmptyLines: "greedy",
        transformHeader: (header) => header.trim(),
      });
      if (parsed.errors.length)
        throw fail(400, `CSV error: ${parsed.errors[0].message}`);
      if (Object.keys(parsed.meta.renamedHeaders || {}).length)
        throw fail(400, "CSV column headers must be unique");
      if (
        !["name", "code", "address", "phone"].every((key) =>
          parsed.meta.fields.includes(key),
        )
      )
        throw fail(400, "CSV needs name, code, address, and phone headers");
      if (!parsed.data.length || parsed.data.length > 1000)
        throw fail(400, "Import between 1 and 1,000 customer rows");
      const errors = [];
      const seen = new Set();
      parsed.data.forEach((row, index) => {
        try {
          customer(row);
          const code = row.code.trim().toLowerCase();
          if (
            seen.has(code) ||
            db.prepare("SELECT id FROM customers WHERE lower(code)=?").get(code)
          )
            throw fail(409, "Duplicate customer code");
          seen.add(code);
        } catch (error) {
          errors.push({ row: index + 2, message: error.message });
        }
      });
      if (errors.length || !body.commit)
        return {
          valid: errors.length === 0,
          total: parsed.data.length,
          imported: 0,
          errors,
        };
      transaction(db, () => parsed.data.forEach((row) => saveCustomer(row)));
      return {
        valid: true,
        total: parsed.data.length,
        imported: parsed.data.length,
        errors: [],
      };
    },
  );
}
