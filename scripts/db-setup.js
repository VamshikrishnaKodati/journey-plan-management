import { openDatabase } from "../server/db.js";
import { migrateModules, seedDatabase } from "../server/modules/schema.js";

const db = await openDatabase();
try {
  await migrateModules(db);
  const seeded = await seedDatabase(db);
  console.log(
    seeded
      ? "Database migrated and demo data seeded."
      : "Database migrated; demo data already present.",
  );
} finally {
  await db.close();
}
