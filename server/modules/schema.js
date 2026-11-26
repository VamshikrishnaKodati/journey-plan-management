export function migrateModules(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS masters (
    id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('company','warehouse','vehicle','role','stockist')),
    name TEXT NOT NULL, company_id INTEGER REFERENCES masters(id), active INTEGER NOT NULL DEFAULT 1,
    UNIQUE(kind,name,company_id)
  );
  CREATE TABLE IF NOT EXISTS route_templates (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    company_id INTEGER NOT NULL REFERENCES masters(id), warehouse_id INTEGER REFERENCES masters(id), vehicle_id INTEGER REFERENCES masters(id),
    role_id INTEGER NOT NULL REFERENCES masters(id), user_id INTEGER NOT NULL REFERENCES users(id),
    valid_from TEXT NOT NULL, valid_to TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
    frequency TEXT NOT NULL DEFAULT 'daily', weekdays TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
    start_time TEXT NOT NULL DEFAULT '09:00', version INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS route_customers (
    route_id INTEGER NOT NULL REFERENCES route_templates(id), customer_id INTEGER NOT NULL REFERENCES customers(id),
    position INTEGER NOT NULL, duration INTEGER NOT NULL DEFAULT 30, priority TEXT NOT NULL DEFAULT 'normal',
    PRIMARY KEY(route_id,customer_id)
  );`);
  const add = (table, column, definition) => {
    if (
      !db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .some((row) => row.name === column)
    )
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  add("users", "active", "INTEGER NOT NULL DEFAULT 1");
  add("users", "employee_role_id", "INTEGER REFERENCES masters(id)");
  for (const [name, definition] of Object.entries({
    company_id: "INTEGER REFERENCES masters(id)",
    stockist_id: "INTEGER REFERENCES masters(id)",
    sector: "TEXT NOT NULL DEFAULT ''",
    town: "TEXT NOT NULL DEFAULT ''",
    dealer_category: "TEXT NOT NULL DEFAULT ''",
    shop_category: "TEXT NOT NULL DEFAULT ''",
    visit_frequency: "TEXT NOT NULL DEFAULT 'Daily'",
    latitude: "REAL",
    longitude: "REAL",
    active: "INTEGER NOT NULL DEFAULT 1",
  }))
    add("customers", name, definition);
  add("plans", "route_id", "INTEGER REFERENCES route_templates(id)");
  add("plans", "route_version", "INTEGER");
  add("stops", "scheduled_time", "TEXT NOT NULL DEFAULT ''");
  add("stops", "duration", "INTEGER NOT NULL DEFAULT 30");
  add("stops", "priority", "TEXT NOT NULL DEFAULT 'normal'");
  add("stops", "unplanned", "INTEGER NOT NULL DEFAULT 0");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS route_daily_assignment ON plans(route_id,scheduled_date) WHERE route_id IS NOT NULL",
  );
  db.exec("CREATE INDEX IF NOT EXISTS stops_customer ON stops(customer_id)");
  if (!db.prepare("SELECT id FROM masters LIMIT 1").get()) {
    db.prepare("INSERT INTO masters(kind,name) VALUES('company',?)").run(
      "Durgapur Distribution",
    );
    const company = db
      .prepare("SELECT id FROM masters WHERE kind='company'")
      .get().id;
    db.prepare(
      "INSERT INTO masters(kind,name,company_id) VALUES('warehouse',?,?)",
    ).run("Durgapur Main Warehouse", company);
    db.prepare(
      "INSERT INTO masters(kind,name,company_id) VALUES('vehicle',?,?)",
    ).run("WB 40 AB 1024", company);
    db.prepare(
      "INSERT INTO masters(kind,name,company_id) VALUES('stockist',?,?)",
    ).run("Sumit Traders", company);
    db.prepare("INSERT INTO masters(kind,name) VALUES('role',?)").run(
      "Van Sales Executive",
    );
    const role = db
      .prepare("SELECT id FROM masters WHERE kind='role'")
      .get().id;
    db.prepare("UPDATE users SET employee_role_id=? WHERE role='sales'").run(
      role,
    );
    db.prepare(
      "UPDATE customers SET company_id=?,sector=zone,town='Durgapur',dealer_category='General Trade',shop_category='Retailers'",
    ).run(company);
    db.prepare(
      "UPDATE customers SET stockist_id=(SELECT id FROM masters WHERE kind='stockist' LIMIT 1)",
    ).run();
  }
}
