import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createApp, businessDate } from "../server/app.js";

// Own the test server in-process: Windows sandbox teardown cannot use taskkill.
// Never inherit a hosted DATABASE_URL into a server with destructive test fixtures.
process.env.DATABASE_URL = "";
process.env.E2E = "1";
process.env.E2E_SECRET = randomBytes(24).toString("hex");
process.env.DEMO_PASSWORD = "JourneyDemo!2026";
process.env.LOGIN_RATE_LIMIT = "200";
// Keep one browser run stable across midnight; calendar rollover is covered by API tests.
const date = businessDate();
// E2E_PORT=0 selects a free port and a separate disposable database for concurrent reviews.
const port = Number(process.env.E2E_PORT ?? 4173);
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error("Choose a valid E2E_PORT");
const app = await createApp({
  databaseUrl: "",
  dbPath: port === 4173 ? "data/e2e-pglite" : `data/e2e-pglite-${process.pid}`,
  today: () => date,
});
try {
  await app.listen({ host: "127.0.0.1", port });
  const baseURL = `http://127.0.0.1:${app.server.address().port}`;
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(
        new URL("../node_modules/@playwright/test/cli.js", import.meta.url),
      ),
      "test",
      "--config=playwright.chromium.config.js",
      ...process.argv.slice(2),
    ],
    {
      stdio: "inherit",
      env: { ...process.env, E2E_MANAGED_SERVER: "1", E2E_BASE_URL: baseURL },
    },
  );
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
} finally {
  await app.close();
}
