# How we built this application, step by step

This guide explains the implementation in dependency order so another developer can understand, maintain or recreate it. For an existing checkout, start with the [README quick start](../README.md#run-locally).

## 1. Turn the documents into acceptance criteria

The system-test assignment defines administrators creating dated customer plans and salespeople accessing today's visits on mobile. Its requirements cover customer details, visit actions, responsiveness, limited connectivity, touch targets and loading times. The Word reference and shared screenshots expand administration into dashboards, customers, employees, routes and tracking.

Record that scope in [requirements.md](requirements.md) and [modules.md](modules.md). Keep optional ideas separate from supplied requirements. Resolve unclear behavior explicitly: business timezone, multiple assignments, empty plans, visit outcomes, simple order pricing and offline conflicts. The requirements document records these forward-engineered decisions.

## 2. Choose the architecture and install dependencies

Use React/TypeScript with Vite for the frontend, Fastify for the API and PostgreSQL for storage (PGlite locally). The local Node process serves the API and frontend. Hosted Vercel Functions require a durable PostgreSQL connection. Use Dexie for browser IndexedDB and Workbox for the offline shell.

```mermaid
flowchart TD
  Requirements[Requirements and reference workflows] --> Model[Data model and API contracts]
  Model --> Server[Fastify and PostgreSQL]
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
| Route templates     | Reusable validity, employee assignment and daily/weekly/monthly per-customer schedule |
| Route customers     | Sequence, duration and priority                                  |
| Dated plans / stops | Working-day snapshots and individual customer visits             |
| Orders              | Simple sales records associated with visits                      |
| Operations          | Unique replay identifier, payload fingerprint and saved response |

Keep templates separate from dated visits so editing a route cannot destroy historical work. Store money as integer paise. Use foreign keys and transactions to prevent partial plan/order saves. Implement additive migrations in `server/modules/schema.js`; initialize the original tables in `server/app.js`.

Local PGlite data stays under ignored `data/`. The earlier SQLite database can be copied into an empty local store with `node scripts/import-local-sqlite.js`; the importer creates a consistent backup and verifies every table count. Existing records and credentials are preserved.

## 4. Add authentication and server authorization

Implement salted scrypt password hashing in `server/security.js` and HttpOnly cookie sessions in `server/app.js`. Enforce administrator roles on management APIs and assignment ownership on salesperson APIs. The server's business date determines today's visibility.

Require the custom mutation header, limit login attempts, invalidate sessions on logout/deactivation and send no-store headers for authenticated responses. Hiding UI navigation is not an authorization boundary. Seed demo accounts only when the database has no users; startup must not reset existing passwords.

## 5. Implement customers, master data and employees

Build catalog APIs in `server/modules/catalog.js` and the corresponding pages in `src/modules/Customers.tsx`, `Masters.tsx` and `Users.tsx`. They supply dependencies for route assignment.

For CSV, parse rows, preview validation errors, reject duplicates and commit only a confirmed valid import atomically. Escape spreadsheet formula cells during export. Put shared page/dialog helpers in `src/modules/common.tsx` and typed models in `models.ts`.

![Customer management](media/customers.png)

## 6. Add the four-step route wizard

`src/modules/RouteWizard.tsx` follows the reference workflow:

1. Basic information: name/code, validity, Country/State/City, company, warehouse, vehicle, role and employee.
2. Frequency and customers: separate Daily/Weekly/Monthly buckets, searchable customer picker, counts, removal and duplicate prevention. A customer belongs to one bucket per route.
3. Schedule: day-wise weekly cards, date-wise monthly grid, first-visit time with **Apply time to all**, per-customer time/duration/priority/sequence, and move/remove controls.
4. Review: location, three frequency summaries and the complete customer timing table before saving.

`server/modules/routes.js` validates company relationships, dates, location, weekday/date eligibility and schedule overlaps. Generate dated plans idempotently and preserve current/historical visits when templates change. Archive deleted routes rather than erasing recorded work. Weekly days and monthly dates are assigned per customer, not copied to every customer by default.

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

The browser test server uses port 4173 and `data/e2e-pglite/`. Fixtures reset that test database only. The current API/calendar suite contains 55 passing checks. The full browser suite passed 94 checks with 2 intentional skips and 0 failures across desktop, phone and tablet in 13.8 minutes. Physical one-handed usability remains manual. Read the [dated review](chromium-review-2026-11-26.md) for earlier evidence and limitations.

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

For a change, update the owning module, its documented business rule and the relevant behavioral checks. Preserve historical visits during schema/template changes. Back up the application database consistently and never clear browser data with unsynced work.

## 15. Deploy the web application and build the mobile client

The web application is deployed on Vercel with Neon PostgreSQL. `api/index.mjs` forwards API requests to the existing Fastify app, and `vercel.json` rewrites `/api/*` to that function, serves `dist/` from the CDN and sets security/cache headers. Run `npm run db:setup` once against the production `DATABASE_URL`, set the production environment variables in Vercel, then `vercel --prod`.

The Expo client in `mobile/` shares the API. It stores the Bearer token in SecureStore, caches today's stops for offline reading, and sends versioned visit updates with operation IDs. Point `EXPO_PUBLIC_API_URL` at the deployed URL or a LAN address. Administrator modules remain web-only.

Deployment values, verification results and operational limits are in [deployment.md](deployment.md). Demo accounts remain public; replace them and arrange backups/conflict support before using real data, and validate the intended physical devices.
