import { DatabaseSync, backup } from "node:sqlite";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { openDatabase } from "../server/db.js";
import { migrateModules } from "../server/modules/schema.js";

// Copy into an empty LOCAL PostgreSQL-compatible store; never overwrite either database.
const sourcePath = resolve(
  process.env.SQLITE_IMPORT_SOURCE || "data/journey.sqlite",
);
const targetPath = resolve(process.env.PGLITE_PATH || "data/pglite");
assert.notEqual(sourcePath, targetPath);
const source = new DatabaseSync(sourcePath, { readOnly: true });
const target = await openDatabase({ url: "", path: targetPath });
const tables = [
  "masters",
  "users",
  "sessions",
  "customers",
  "route_templates",
  "route_customers",
  "plans",
  "stops",
  "orders",
  "operations",
];
const counts = {};
try {
  await migrateModules(target);
  for (const table of tables)
    assert.equal(
      Number(
        (await target.prepare(`SELECT count(*) AS n FROM ${table}`).get()).n,
      ),
      0,
      `Destination ${table} is not empty; import refused`,
    );
  const backupPath = `${sourcePath}.before-postgres-${Date.now()}.sqlite`;
  await backup(source, backupPath);
  source.exec("BEGIN");
  const snapshots = new Map();
  for (const table of tables)
    snapshots.set(table, source.prepare(`SELECT * FROM ${table}`).all());
  const names = source
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all()
    .map((row) => row.name);
  assert.deepEqual(
    names.sort(),
    [...tables].sort(),
    "Unknown source tables need review before import",
  );
  await target.transaction(async (tx) => {
    for (const table of tables) {
      const columns = await tx
        .prepare(
          "SELECT column_name,is_identity FROM information_schema.columns WHERE table_schema='public' AND table_name=?",
        )
        .all(table);
      const rows = snapshots.get(table);
      for (const row of rows) {
        const keys = Object.keys(row);
        for (const key of keys)
          assert.ok(
            columns.some((column) => column.column_name === key),
            `Unmapped source column ${table}.${key}`,
          );
        const override = columns.some((column) => column.is_identity === "YES")
          ? " OVERRIDING SYSTEM VALUE"
          : "";
        await tx
          .prepare(
            `INSERT INTO ${table}(${keys.map((key) => `"${key}"`).join(",")})${override} VALUES(${keys.map(() => "?").join(",")})`,
          )
          .run(...keys.map((key) => row[key]));
      }
      if (
        columns.some(
          (column) =>
            column.column_name === "id" && column.is_identity === "YES",
        )
      )
        await tx
          .prepare(
            `SELECT setval(pg_get_serial_sequence(?, 'id'),coalesce((SELECT max(id) FROM ${table}),1),(SELECT count(*)>0 FROM ${table}))`,
          )
          .get(table);
      const actual = Number(
        (await tx.prepare(`SELECT count(*) AS n FROM ${table}`).get()).n,
      );
      assert.equal(actual, rows.length, `${table} count differs after import`);
      counts[table] = actual;
    }
  });
  source.exec("COMMIT");
  console.log(
    JSON.stringify({ imported: true, counts, backupPath, targetPath }, null, 2),
  );
} finally {
  source.close();
  await target.close();
}
