# How we built this application, step by step

This guide explains the implementation in dependency order so another developer can understand, maintain or recreate it. For an existing checkout, start with the [README quick start](../README.md#run-locally).

## 1. Turn the documents into acceptance criteria

The system-test assignment defines administrators creating dated customer plans and salespeople accessing today's visits on mobile. Its requirements cover customer details, visit actions, responsiveness, limited connectivity, touch targets and loading times. The Word reference and shared screenshots expand administration into dashboards, customers, employees, routes and tracking.

Record that scope in [requirements.md](requirements.md) and [modules.md](modules.md). Keep optional ideas separate from supplied requirements. Resolve unclear behavior explicitly: business timezone, multiple assignments, empty plans, visit outcomes, simple order pricing and offline conflicts. The requirements document records these forward-engineered decisions.

## 2. Choose the architecture and install dependencies

Use React/TypeScript with Vite for the frontend, Fastify for the API and SQLite for storage. The same Node process serves the API and production frontend. Use Dexie for browser IndexedDB and Workbox for the offline shell.

```mermaid
flowchart TD
  Requirements[Requirements and reference workflows] --> Model[Data model and API contracts]
  Model --> Server[Fastify and SQLite]
  Model --> UI[React modules]
  UI --> Offline[IndexedDB outbox and PWA shell]
  Server --> Tests[API and browser tests]
  Offline --> Tests
  Tests --> Evidence[Reports, screenshots and videos]
```

Install Node.js 24+, then `npm ci`. The committed lockfile controls dependency versions. `src/main.tsx` starts the UI, `server/index.js` starts the listener and `vite.config.js` configures the build and development proxy.

## 3. Build the data model first

| Record              | Responsibility                                                   |
| ------------------- | ---------------------------------------------------------------- |
| Users / sessions    | Accounts, roles and authenticated access                         |
| Master records      | Companies, warehouses, vehicles, employee roles and stockists    |
| Customers           | Identity, address, contact, company and optional coordinates     |
| Route templates     | Reusable validity, employee assignment and daily/weekly schedule |
| Route customers     | Sequence, duration and priority                                  |
| Dated plans / stops | Working-day snapshots and individual customer visits             |
| Orders              | Simple sales records associated with visits                      |
| Operations          | Unique replay identifier, payload fingerprint and saved response |

Keep templates separate from dated visits so editing a route cannot destroy historical work. Store money as integer paise. Use foreign keys and transactions to prevent partial plan/order saves. Implement additive migrations in `server/modules/schema.js`; initialize the original tables in `server/app.js`.

Runtime SQLite files stay under ignored `data/`. Existing business records are preserved during migrations.

## 4. Add authentication and server authorization

Implement salted scrypt password hashing in `server/security.js` and HttpOnly cookie sessions in `server/app.js`. Enforce administrator roles on management APIs and assignment ownership on salesperson APIs. The server's business date determines today's visibility.

Require the custom mutation header, limit login attempts, invalidate sessions on logout/deactivation and send no-store headers for authenticated responses. Hiding UI navigation is not an authorization boundary. Seed demo accounts only when the database has no users; startup must not reset existing passwords.

## 5. Implement customers, master data and employees

Build catalog APIs in `server/modules/catalog.js` and the corresponding pages in `src/modules/Customers.tsx`, `Masters.tsx` and `Users.tsx`. They supply dependencies for route assignment.

For CSV, parse rows, preview validation errors, reject duplicates and commit only a confirmed valid import atomically. Escape spreadsheet formula cells during export. Put shared page/dialog helpers in `src/modules/common.tsx` and typed models in `models.ts`.

![Customer management](media/customers.png)

## 6. Add the four-step route wizard

`src/modules/RouteWizard.tsx` follows the reference workflow:

1. Basic information: name/code, validity, company, warehouse, vehicle, role and employee.
2. Customers: eligible selection, removal and duplicate prevention.
3. Schedule: daily/weekly frequency, start time, sequence, duration and priority.
4. Review: inspect the full configuration before saving.

`server/modules/routes.js` validates company relationships, dates, weekday eligibility and schedule overlaps. Generate dated plans idempotently and preserve current/historical visits when templates change. Archive deleted routes rather than erasing recorded work.

![Schedule configuration](media/route-schedule.png)

Keep the original one-day assignment form in `src/components/Admin.tsx` under **Daily Plans**. Reusing that flow preserves the earlier architecture while adding the richer route workflow.

## 7. Build mobile visits and customer details

`src/components/Sales.tsx` shows assigned routes, visit counters, customer cards, search and outcome filters. Distinguish no assignment from an assigned plan without customers. Preserve the plan name when multiple assignments exist.

`VisitDialog.tsx` presents customer context, notes, outcomes and simple orders. Keep the visit version captured when the form opens so background refresh cannot silently turn a stale draft into an overwrite.

Load `VisitMap.tsx` on demand. Validate coordinate pairs, retain attribution and keep the customer list available if maps cannot load. Company-scoped unplanned visits require connectivity.

<img src="media/customer-details.png" alt="Mobile customer context and actions" width="320" />

## 8. Make offline writes durable and replay-safe

`src/data.ts` owns the IndexedDB snapshot and pending-action outbox:

1. Validate the action.
2. Persist the pending operation and updated local visit transactionally.
3. Show queued feedback after persistence succeeds.
4. Retry online, on reopen, or during manual synchronization.
5. Remove the operation only after server confirmation.

The server commits the visit/order and operation result together. Replaying an identical operation returns its original result; a different payload with the same identifier is rejected.

Keep conflicted notes for export, block dependent edits to that visit and continue independent actions. Merge fresh assignments without erasing pending fields. Block sign-out while unsynced work exists. Tests deliberately cover delayed responses, reconnects, multiple devices and refresh during an open editor.

## 9. Add the offline shell and update recovery

Configure Workbox in `vite.config.js`, excluding authenticated `/api/` navigation from shell fallback. Lazy-load admin, map and CSV chunks. Initial login/download needs a connection.

`ApplicationUpdates.tsx` displays an update action. `/api/application-update` opens the current `/api/application-shell` outside the legacy navigation cache, preserving cookies and IndexedDB. A regression installs an old worker, proves the stale screen persists, then recovers with another old tab open and pending notes intact.

## 10. Add dashboard and progress tracking

`Dashboard.tsx` derives totals, assignments, outcomes and activity from stored records. `Tracking.tsx` adds date, employee, plan and outcome filters, visit inspection and CSV export. Dashboard counts must never be copied from demonstration screenshots.

![Dashboard](media/dashboard.png)

## 11. Review usability and performance

Use consistent spacing, readable labels, semantic status text, keyboard focus and minimum 44 × 44 CSS-pixel visible button targets. Keep large tables inside horizontally scrollable containers.

Ponytail provides implementation/review structure, Unslop provides UI guidance and Playwright verifies the browser behavior. Their optional project-local setup is in `.opencode/` and `.agents/skills/`.

Precompress assets with `scripts/compress-dist.js`, cache hashed assets, revalidate entry HTML/service workers and index assignment/date lookups. Measure plan loading and customer-detail opening with an explicit network profile and dataset size.

## 12. Execute the assignment and regression tests

```bash
npm run build
npm test
npx playwright install chromium
npm run test:chromium
```

`tests/api.test.js` and `tests/modules.test.js` check access control, validation, atomicity, duplicate prevention and schedules. `tests/e2e/` checks the assignment scenarios and module/offline integration in real browsers.

The browser test server uses port 4173 and `data/e2e.sqlite`. Fixtures reset that test database only. The recorded review passed 28 API checks and 64 browser checks, with two duplicate timing cases skipped. Physical one-handed usability remains manual. Read the [dated review](chromium-review-2026-11-26.md) for exact evidence and limitations.

## 13. Capture screenshots and videos safely

```bash
npm run build
npx playwright install chromium
npm run capture:demo
```

`scripts/capture-demo.js` starts a separate in-memory application, seeds synthetic routes/customers, records two walkthroughs and captures the actual UI. It does not use live records or account passwords. Output goes to `docs/media/`; temporary recordings stay under ignored `.review-assets/`.

See the [media gallery](media/README.md). Optionally set `CHROMIUM_EXECUTABLE_PATH` to use an already installed Chromium executable.

## 14. Run and maintain the project

Use `npm start` and open `http://127.0.0.1:3001`. Select a different port, database or company timezone through environment variables. The app does not automatically load `.env` files.

For a change, update the owning module, its documented business rule and the relevant behavioral checks. Preserve historical visits during schema/template changes. Back up SQLite consistently and never clear browser data with unsynced work.

The repository contains a local application, not a deployed production service. Hosting it requires managed accounts, HTTPS, secure cookies, backups, conflict support and checks on the intended physical devices.
