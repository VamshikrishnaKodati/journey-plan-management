> Current operating notes. The backend uses PostgreSQL (Neon in production, PGlite locally). The web application is deployed on Vercel and an Expo React Native client lives in `mobile/`. See [deployment.md](deployment.md) for live URLs and environment setup. Earlier SQLite-specific history is retained only in dated reports.

# Journey Plan Management

An implementation of the supplied Van Sales Journey Plan documents and application screenshots: an admin dashboard, customer/CSV/user/master-data modules, a four-step route wizard, scheduling, progress tracking, and mobile visits with customer details, maps, unplanned visits, orders and offline recording.

## Run

Requires Node.js 24 or newer and npm. This checkout was validated with Node 25.2.0 on Windows. Expo SDK 58 officially supports Node `^22.13`, `^24.3` or `^26`; Node 25 works but prints an engine warning.

```powershell
npm.cmd ci
npm.cmd ci --prefix .opencode
npm.cmd run build
npm.cmd start
```

Open **http://127.0.0.1:3001**. On macOS/Linux, use `npm` instead of `npm.cmd`.

**Still seeing the original green single-page admin screen?** Open **http://localhost:3001/api/application-update** on the same hostname you normally use. It replaces the old offline worker and loads the current dashboard without deleting login cookies or saved offline data. Use `127.0.0.1` in that recovery URL instead if that is your normal hostname. The current admin footer reads **v2.0.0**. Future releases display a visible update prompt; save open forms before accepting it. See [feature verification](feature-verification.md).

| Account            | Username          | Password on a new database |
| ------------------ | ----------------- | -------------------------- |
| Administrator      | `admin_test`      | `JourneyDemo!2026`         |
| Salesperson        | `vansales_test01` | `JourneyDemo!2026`         |
| Second salesperson | `vansales_test02` | `JourneyDemo!2026`         |

The administrator opens **Routes → Create route**, selects a company and the **Van Sales Executive** role, assigns **Arun Kumar**, selects customers, configures the schedule and reviews the route. An eligible active route produces today's plan when the salesperson signs in. **Daily Plans** retains the original one-date assignment form. Existing plans and visits are preserved.

Ten sample customers, one company, warehouse, vehicle, stockist and employee role are seeded in a new database; reusable routes start empty. Add additional records under **Master data**. These are local demonstration records/accounts, not credentials supplied by the documents. Dashboard counts always come from stored data. See [the complete module checklist](modules.md) for all features and the adopted business rules.

For development, run `npm.cmd run server` and `npm.cmd run dev` in separate terminals. Offline reload uses the service worker in the production build, so use `build` + `start` when testing offline behavior.

## Why this stack

- **React + TypeScript + Vite:** typed client models, focused components, and a small static build. No SEO or server-rendering requirement justifies a larger web framework here.
- **Fastify:** HTTP routing, session hooks, input boundaries, rate limits, and static asset delivery in one local process.
- **PostgreSQL / Neon:** durable transactional records. Neon hosts production; PGlite provides a local PostgreSQL-compatible store without a separate installation. The same SQL and transaction boundaries serve both.
- **IndexedDB / Dexie:** transactional storage for downloaded plans and an outbox of pending visit actions.
- **Workbox:** production application-shell caching; authenticated API responses never enter a shared service-worker cache.
- **Playwright:** actual browser execution, desktop/mobile/tablet layouts, offline transitions, screenshots, traces, and HTML reports.
- **Papa Parse:** quoted CSV parsing and spreadsheet-safe exports; import is previewed, validated and committed atomically.
- **Leaflet:** customer-coordinate maps with accessible list fallback and OpenStreetMap attribution. Maps load on demand.

Source layout: `server/app.js` wires the API and database; `server/db.js` owns the PostgreSQL/PGlite adapter; `server/modules/` owns catalog, route, scheduling and tracking behavior. `api/index.mjs` is the Vercel Function entrypoint, `server.mjs` the long-running local entrypoint, and `mobile/` the Expo client. `src/modules/` separates the admin/mobile modules, while `src/data.ts` owns browser persistence and synchronization. See [module ownership](modules.md#code-ownership). No SSGA files are used.

## Checks

```powershell
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium webkit
npm.cmd run test:e2e
npm.cmd run test:report
```

Desktop and mobile Chromium projects use installed Chrome. If Chrome is absent, install it or remove their `channel: 'chrome'` settings to use Playwright's downloaded Chromium. The tablet project uses downloaded WebKit. Browser emulation does not establish physical phone usability.

E2E tests start a production server on port 4173. **`data/e2e-pglite/` is dedicated test data and its business records are cleared before every browser test.** Normal local data lives in `data/pglite/`; it is never reset by the test suite. Module migrations add columns/tables transactionally. Do not point a live deployment at the E2E database.

Failure screenshots, video and traces go to `test-results/`; the interactive report is `playwright-report/index.html`. Success screenshots cover administrator creation, mobile visits and customer details. The performance test attaches its exact network profile and measurements.

## OpenCode and the requested skills

```powershell
npm.cmd run opencode
```

This launches installed OpenCode with project-local config/data/cache/state directories and **Ponytail full** enabled. OpenCode 1.19.4's plugin configuration was verified with `opencode debug config`. Run `/journey-review` for the combined review workflow, or `/ponytail full` in an existing session. New skills are discoverable in the next OpenCode session.

- [Ponytail](https://github.com/DietrichGebert/ponytail): local plugin in `.opencode/node_modules`, explicit instructions in `.opencode/skills/ponytail`. MIT license retained.
- [Unslop](https://github.com/heydamir/unslop): installed with its supporting references in `.opencode/skills/unslop`. Created by **Damir Sokolovsky (@heydamir)**, CC BY 4.0; attribution retained in the installed skill.
- [Playwright CLI](https://github.com/microsoft/playwright-cli): installed as a project dev dependency. Use `npm.cmd run browser -- --help` or `npx.cmd playwright-cli`. Its skill and references are installed in `.opencode/skills/playwright-cli` and `.agents/skills/playwright-cli`.

The project-local launcher avoids changing global OpenCode settings. It does not configure an AI provider or copy credentials; use your own supported provider configuration when required.

## Data integrity and offline behavior

Plan visibility is determined by the server's business date and authenticated assignment. Drafts and future plans do not appear today. Multiple plans for a day are supported, and cards retain their plan name. Empty active plans are intentionally supported for TS-006.

Map locations require latitude and longitude entered in Customers; existing customers without coordinates are shown in the list. Adding an unplanned visit requires a connection and a company-scoped active assignment. The resulting visit uses the same offline notes/orders workflow. External map tiles are not bulk cached; the list remains available when tiles cannot load. Administrator management requires a connection.

Download a plan online before working offline. Notes and visit status are saved together with a durable, user-scoped outbox operation. Reopening the app, reconnecting, or pressing **Sync visits** retries pending actions. Operation IDs make retries idempotent, so a lost response cannot duplicate an order. Money is stored as integer paise. The app never labels queued orders as server-confirmed orders.

Concurrent edits are rejected using visit versions. An open visit form keeps the version it was opened with, even when a background refresh receives newer server data. Conflicting work stays locally available and can be exported as JSON; no automatic last-writer overwrite occurs. A conflict blocks later edits to that visit while other customers' actions continue syncing. Fresh assignments and unaffected customer data still download without replacing pending edits. A past-day action also remains recoverable rather than being silently applied to a different day. Conflict reconciliation is currently a manual administrator/support process. Sign-out is blocked while the current user has unsynced work. A normal successful sign-out clears downloaded plans.

Browser storage is not a backup or encrypted vault. Use a trusted device, keep pending data until synchronized, and do not clear browser storage while work is queued. Offline access displays the previously authenticated user's cached plan; online operations always require a valid server session.

## Configuration and production boundary

| Environment variable | Default            | Meaning                                                           |
| -------------------- | ------------------ | ----------------------------------------------------------------- |
| `HOST`               | `127.0.0.1`        | Local bind address; use `0.0.0.0` for a physical phone             |
| `PORT`               | `3001`             | Local HTTP port                                                   |
| `DATABASE_URL`       | Not set            | Hosted PostgreSQL connection string (Neon in production)          |
| `PGLITE_PATH`        | `data/pglite`      | Local PostgreSQL-compatible store                                 |
| `PG_POOL_MAX`        | `3`                | Connections per process/function instance                         |
| `BUSINESS_TIMEZONE`  | `Asia/Kolkata`     | Company calendar timezone                                         |
| `DEMO_PASSWORD`      | `JourneyDemo!2026` | Seed password; applies only when creating users in a new database |
| `DB_MIGRATE`         | `true`             | Set `false` when schema is applied explicitly                     |
| `DB_SEED`            | `true`             | Set `false` to skip demo seeding                                  |
| `COOKIE_SECURE`      | `false`            | Set `true` behind HTTPS                                           |
| `LOGIN_RATE_LIMIT`   | `15`               | Login requests per minute per IP; E2E server uses 200             |
| `APP_ORIGINS`        | Not set            | Extra allowed browser origins for the mobile client               |

The local server binds to loopback by default. Production runs on Vercel with Neon, secure cookies, explicit schema setup and demo seeding disabled; see [deployment.md](deployment.md). The demo accounts are public demonstration data. Before using real records, replace them with managed provisioning, arrange database backup/retention and a conflict-resolution process, and validate the intended device fleet. Offline continuity and browser storage have platform limits.

Requirements and unresolved business decisions are documented in [docs/requirements.md](requirements.md). Verification evidence belongs in [docs/test-report.md](test-report.md).
