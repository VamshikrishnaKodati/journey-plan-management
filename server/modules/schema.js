import { passwordHash } from "../security.js";

export async function migrateModules(
  db,
  asOf = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.BUSINESS_TIMEZONE || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date()),
) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS masters (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      kind TEXT NOT NULL CHECK(kind IN ('company','warehouse','vehicle','role','stockist')),
      name TEXT NOT NULL,
      company_id INTEGER REFERENCES masters(id),
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','sales')),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      employee_role_id INTEGER REFERENCES masters(id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      zone TEXT NOT NULL,
      route TEXT NOT NULL,
      company_id INTEGER REFERENCES masters(id),
      stockist_id INTEGER REFERENCES masters(id),
      sector TEXT NOT NULL DEFAULT '',
      town TEXT NOT NULL DEFAULT '',
      dealer_category TEXT NOT NULL DEFAULT '',
      shop_category TEXT NOT NULL DEFAULT '',
      visit_frequency TEXT NOT NULL DEFAULT 'Daily',
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS route_templates (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      company_id INTEGER NOT NULL REFERENCES masters(id),
      warehouse_id INTEGER REFERENCES masters(id),
      vehicle_id INTEGER REFERENCES masters(id),
      role_id INTEGER NOT NULL REFERENCES masters(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      valid_from TEXT NOT NULL,
      valid_to TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      frequency TEXT NOT NULL DEFAULT 'daily',
      weekdays TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
      start_time TEXT NOT NULL DEFAULT '09:00',
      version INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS route_customers (
      route_id INTEGER NOT NULL REFERENCES route_templates(id),
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      position INTEGER NOT NULL,
      duration INTEGER NOT NULL DEFAULT 30,
      priority TEXT NOT NULL DEFAULT 'normal',
      PRIMARY KEY(route_id,customer_id)
    );
    ALTER TABLE route_templates ADD COLUMN IF NOT EXISTS month_dates TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE route_templates ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
    ALTER TABLE route_templates ADD COLUMN IF NOT EXISTS state TEXT NOT NULL DEFAULT '';
    ALTER TABLE route_templates ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
    ALTER TABLE route_customers ADD COLUMN IF NOT EXISTS frequency TEXT;
    ALTER TABLE route_customers ADD COLUMN IF NOT EXISTS weekdays TEXT;
    ALTER TABLE route_customers ADD COLUMN IF NOT EXISTS month_dates TEXT;
    ALTER TABLE route_customers ADD COLUMN IF NOT EXISTS visit_times TEXT NOT NULL DEFAULT '{}';
    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('draft','active')),
      created_by INTEGER NOT NULL REFERENCES users(id),
      route_id INTEGER REFERENCES route_templates(id),
      route_version INTEGER
    );
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS manually_paused INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS generated_on TEXT;
    CREATE TABLE IF NOT EXISTS stops (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      plan_id INTEGER NOT NULL REFERENCES plans(id),
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      position INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','visited','missed','zero_sales')),
      notes TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      scheduled_time TEXT NOT NULL DEFAULT '',
      duration INTEGER NOT NULL DEFAULT 30,
      priority TEXT NOT NULL DEFAULT 'normal',
      unplanned INTEGER NOT NULL DEFAULT 0,
      UNIQUE(plan_id,customer_id)
    );
    ALTER TABLE stops ADD COLUMN IF NOT EXISTS visit_frequency TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS operations (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      fingerprint TEXT NOT NULL,
      response TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      stop_id INTEGER NOT NULL REFERENCES stops(id),
      description TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity>0),
      unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>=0),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS plans_assignment_date ON plans(user_id,scheduled_date,status);
    CREATE INDEX IF NOT EXISTS plans_scheduled_date ON plans(scheduled_date);
    CREATE INDEX IF NOT EXISTS orders_stop ON orders(stop_id);
    CREATE INDEX IF NOT EXISTS stops_customer ON stops(customer_id);
    CREATE UNIQUE INDEX IF NOT EXISTS route_daily_assignment ON plans(route_id,scheduled_date) WHERE route_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS route_code_lower ON route_templates(lower(code));
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users(lower(username));
    CREATE UNIQUE INDEX IF NOT EXISTS customers_code_lower ON customers(lower(code));
    CREATE UNIQUE INDEX IF NOT EXISTS masters_unique ON masters(kind,lower(name),coalesce(company_id,0));
  `);
  // Legacy future previews have not been assigned for their working day yet.
  if (asOf)
    await db
      .prepare(
        "UPDATE plans SET generated_on=? WHERE route_id IS NOT NULL AND scheduled_date>? AND generated_on IS NULL",
      )
      .run(asOf, asOf);
}

export async function seedDatabase(
  db,
  { password = process.env.DEMO_PASSWORD || "JourneyDemo!2026" } = {},
) {
  const existing = await db
    .prepare("SELECT count(*)::int AS n FROM users")
    .get();
  if (existing.n) return false;
  await db.transaction(async (tx) => {
    const company = await tx
      .prepare(
        "INSERT INTO masters(kind,name) VALUES('company',?) RETURNING id",
      )
      .run("Durgapur Distribution");
    await tx
      .prepare(
        "INSERT INTO masters(kind,name,company_id) VALUES('warehouse',?,?)",
      )
      .run("Durgapur Main Warehouse", company.lastInsertRowid);
    await tx
      .prepare(
        "INSERT INTO masters(kind,name,company_id) VALUES('vehicle',?,?)",
      )
      .run("WB 40 AB 1024", company.lastInsertRowid);
    const stockist = await tx
      .prepare(
        "INSERT INTO masters(kind,name,company_id) VALUES('stockist',?,?) RETURNING id",
      )
      .run("Sumit Traders", company.lastInsertRowid);
    const role = await tx
      .prepare("INSERT INTO masters(kind,name) VALUES('role',?) RETURNING id")
      .run("Van Sales Executive");
    const users = [
      ["admin_test", "Route administrator", "admin", null],
      ["vansales_test01", "Arun Kumar", "sales", role.lastInsertRowid],
      ["vansales_test02", "Meera Das", "sales", role.lastInsertRowid],
    ];
    for (const [username, name, userRole, employeeRole] of users)
      await tx
        .prepare(
          "INSERT INTO users(username,name,role,password_hash,employee_role_id) VALUES(?,?,?,?,?)",
        )
        .run(username, name, userRole, passwordHash(password), employeeRole);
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
    const customer = tx.prepare(
      `INSERT INTO customers(name,code,address,phone,zone,route,company_id,stockist_id,sector,town,dealer_category,shop_category)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    for (const [index, name] of names.entries())
      await customer.run(
        name,
        `WBD${String(22793 + index).padStart(7, "0")}`,
        `${12 + index * 3} Market Road, Durgapur, West Bengal`,
        `80175182${String(90 + index).padStart(2, "0")}`,
        index < 5 ? "A Zone" : "B Zone",
        index < 5 ? "Durgapur market" : "Lake Road",
        company.lastInsertRowid,
        stockist.lastInsertRowid,
        index < 5 ? "A Zone" : "B Zone",
        "Durgapur",
        "General Trade",
        "Retailers",
      );
  });
  return true;
}
