# Journey Plan Management

A Van Sales application for planning customer visits and recording field work. Administrators manage customers, employees and routes. Salespeople see today's assignments on mobile and can record downloaded visits when connectivity drops.

**React · TypeScript · Fastify · PostgreSQL · Expo React Native · IndexedDB · Playwright**

**Live application:** https://journey-plan-management.vercel.app
**Expo mobile client:** [`mobile/`](mobile) (shares the same API)

![Dashboard showing live route totals, visit progress and daily assignments](docs/media/prod-dashboard.png)

## Start here

- [Single PDF submission: complete test report, defects and screenshots](docs/submission/Journey-Plan-Test-Submission.pdf)
- [Deployment, production verification and mobile client](docs/deployment.md)
- [How we built it, step by step](docs/BUILD_GUIDE.md)
- [Complete features and module boundaries](docs/modules.md)
- [Standardized record action menus](docs/action-menus.md)
- [Daily, Weekly and Monthly customer schedules](docs/visit-scheduling.md)
- [Compact route creation UI and verification](docs/route-ui-review-2026-11-27.md)
- [Track Progress filters, sales and completion rules](docs/track-progress.md)
- [Requirements and business decisions](docs/requirements.md)
- [Latest scheduling verification](docs/visit-scheduling-review-2026-11-27.md)
- [Configuration, offline behavior and operating notes](docs/OPERATIONS.md)

## Screenshots and videos

All published media comes from the working application with disposable demo data. It contains no live database records or current account passwords.

| Customer management                                        | Route scheduling                                                        |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Searchable customer directory](docs/media/customers.png) | ![Customer order, duration and priority](docs/media/route-schedule.png) |

| Route review                                              | Progress tracking                          |
| --------------------------------------------------------- | ------------------------------------------ |
| ![Final route wizard review](docs/media/route-review.png) | ![Visit tracking](docs/media/tracking.png) |

<p>
  <img src="docs/media/mobile-visits.png" alt="Mobile customer visits" width="280" />
  <img src="docs/media/customer-details.png" alt="Mobile customer details and visit actions" width="280" />
</p>

- [Watch administrator walkthrough — modules and route wizard (WebM)](docs/media/admin-walkthrough.webm)
- [Watch mobile walkthrough — visits, details and saving a visit (WebM)](docs/media/mobile-walkthrough.webm)
- [Production screenshots from the live deployment](docs/media/README.md#production-gallery)
- [Full screenshot gallery and recording instructions](docs/media/README.md)

Videos are committed files. Use GitHub's **View raw** or **Download raw file** if it does not display an inline player.

## Features

| Module         | Capabilities                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------- |
| Dashboard      | Live totals, today's assignments, visit outcomes and recent activity                              |
| Customers      | Search, create/edit, activation, contact/location details and company/stockist context            |
| CSV tools      | Template, row preview/validation, atomic confirmed import and safe export                         |
| Users          | Accounts, application roles, employee roles, password changes and deactivation                    |
| Master data    | Companies, warehouses, vehicles, employee roles and stockists                                     |
| Routes         | Four-step wizard; validity, assignment, daily/weekly/monthly per-customer schedule, sequence, duration and priority    |
| Daily Plans    | Dated multi-customer assignments, drafts and activation                                           |
| Mobile visits  | Today's routes, counters, search, status filters, customer context and map markers                |
| Visit actions  | Notes, outcomes, simple sales orders and eligible unplanned visits                                |
| Track Progress | Date range, customer/route/employee/plan/frequency/outcome filters, sales/completion summaries, sorting, pagination, read-only details and filtered CSV |
| Offline work   | Downloaded plans, durable outbox, reconnect/manual sync, duplicate protection and conflict export |

The [feature checklist](docs/feature-verification.md) distinguishes implemented requirements from optional ideas. Sales orders do not implement inventory, taxation, invoicing or payments. Automatic route optimization, GPS attendance verification and assignment notifications are outside the implemented scope.

## Run locally

Requires **Node.js 24+**, npm and Git. Verification used Node 25.2.0 on Windows.

```bash
git clone https://github.com/VamshikrishnaKodati/journey-plan-management.git
cd journey-plan-management
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:3001**. In Windows PowerShell, use `npm.cmd` and `npx.cmd` if script execution policy blocks the plain commands.

First startup creates a local PostgreSQL-compatible store under `data/pglite`, ten sample customers, supporting master records and the following demo accounts. Reusable routes start empty. Set `DATABASE_URL` to use a hosted PostgreSQL database.

| Role                | Username          | Password on a new database |
| ------------------- | ----------------- | -------------------------- |
| Administrator       | `admin_test`      | `JourneyDemo!2026`         |
| Salesperson — Arun  | `vansales_test01` | `JourneyDemo!2026`         |
| Salesperson — Meera | `vansales_test02` | `JourneyDemo!2026`         |

These defaults apply only to a new database. Existing accounts keep their current passwords. Set `DEMO_PASSWORD` before first startup to choose a different seed password; changing it later does not reset existing accounts.

### Try the first workflow

1. Sign in as administrator and open **Routes → Create route**.
2. Enter a name/code, validity dates and Country/State/City; choose the company, warehouse and vehicle.
3. Select **Van Sales Executive** and **Arun Kumar**.
4. Add customers to the Daily, Weekly or Monthly buckets, assign weekly days or monthly dates per customer, set times, review, then save an active route.
5. Sign in as `vansales_test01`. An eligible route generates today's dated assignment.
6. Open a customer, add notes and a visit outcome, then save. Download the plan online before trying offline work.

For the original one-day assignment flow, use **Daily Plans**.

### Development

Run `npm run server` and `npm run dev` in separate terminals. Use Vite's printed URL. Offline reload requires the production build: `npm run build` followed by `npm start`.

### Deploy and mobile

The web application is deployed on Vercel with Neon PostgreSQL. The Expo React Native client is in `mobile/` and talks to the same API. See [deployment.md](docs/deployment.md) for the live URLs, environment variables, database setup and production verification.

```bash
npm run db:setup                 # apply schema and seed an empty DATABASE_URL
vercel --prod                    # deploy the web application

cd mobile
npm ci
npm run typecheck
npm run export:android
npm start
```

Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to the deployed URL or to a LAN address when testing against a local server. Start the local API with `HOST=0.0.0.0 npm start` so a physical phone can reach it.

## Architecture and technology choices

```mermaid
flowchart LR
  Admin[Administrator browser] --> UI[React and TypeScript]
  Sales[Salesperson browser] --> UI
  Phone[Expo React Native client] --> API
  UI --> API[Fastify API and sessions]
  API --> DB[(Neon PostgreSQL)]
  UI <--> Outbox[(IndexedDB plans and outbox)]
  Worker[Workbox offline shell] --> UI
  Outbox -->|Replay pending work online| API
  UI --> CDN[Vercel static CDN]
```

| Technology                | Why it fits                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------- |
| React + TypeScript + Vite | Typed UI models, focused modules and a static application build                        |
| Fastify                   | API routing, session checks and static delivery in one process                         |
| PostgreSQL / Neon         | Hosted durable transactional storage; PGlite provides local PostgreSQL for development |
| Vercel Functions          | Hosts the Fastify API and serves the static build from the CDN                         |
| Expo React Native         | Native Android/iOS client using the same session and visit APIs                        |
| Dexie / IndexedDB         | User-scoped downloaded plans and a persistent offline outbox                           |
| Workbox / Vite PWA        | Offline shell, installation and visible update handling                                |
| Leaflet                   | On-demand coordinate maps with a customer-list fallback                                |
| Papa Parse                | CSV parsing, import preview and safe export                                            |
| Playwright + axe-core     | Browser workflows, responsive/offline checks and accessibility scans                   |

```text
src/components/    Login, daily plans, mobile visits and visit editor
src/modules/       Dashboard, customers, users, routes, masters and tracking
src/data.ts        API access, IndexedDB and synchronization
server/app.js      Application wiring, sessions and daily visit APIs
server/modules/   Schema migrations, catalogs, routes and progress
server/db.js      PostgreSQL/PGlite adapter and connection pool
api/index.mjs     Vercel Function entrypoint
mobile/           Expo React Native client
tests/            API tests and browser scenarios
scripts/          Compression, database setup, demo capture and review
docs/             Build guide, deployment, requirements and public media
.opencode/        Optional project-local coding tools and skills
```

## Latest update

Route creation now has prominent frequency controls, compact searchable checkbox selection, direct frequency moves, weekday tabs, a seven-column monthly grid, three-dot timing actions and drag/menu sequencing. Saved per-day/date clocks and the combined preview use the same timeline as generated Journey Plans. The four-step workflow and existing records are preserved.

Verification: **55 baseline server/calendar checks plus 6 new timing checks passed**. The **12-case route browser matrix passed** across desktop, phone and tablet; a final three-case selection-layout rerun also passed. See the [UI checklist, actual results and screenshots](docs/route-ui-review-2026-11-27.md).

![Compact monthly timing and combined date-wise preview](docs/media/route-combined-preview.png)

### Previous Track Progress update

**Track Progress** now supports inclusive date ranges, customer search, route/employee/plan/frequency/outcome filters, total sales and completion summaries, sorting, pagination and filtered CSV export. The shared three-dot menu opens read-only visit, sales-order and notes details. Completion counts **Visited + Zero Sales**, excluding Pending and Missed.

Verified: **54 server/calendar checks**, **36 selected browser regression checks**, and **9 final isolated Track Progress browser checks** passed. See the [Update 3 verification report](docs/track-progress-review-2026-11-27.md) and [monitoring guide](docs/track-progress.md). The report records actual test runs and their environment limitations.

![Filtered visit progress and sales summary](docs/media/progress-summary.png)

### Previous scheduling update

Routes now support **Daily, Weekly and Monthly schedules per customer**, separate frequency buckets, day-wise weekly and date-wise monthly assignment, per-customer times, frequency counts and complete review summaries. Generated plans include only customers due that day; unavailable monthly dates are skipped. Read the [scheduling guide](docs/visit-scheduling.md).

Verification: **55 server/calendar tests passed**. The full browser suite passed **94 checks with 2 intentional skips** across desktop Chrome, Pixel 7 Chrome and iPad Mini WebKit (13.8 minutes). The production build succeeds and the Expo client type-checks and bundles. The live deployment was smoke-tested with 0 automated axe violations on the dashboard, customers, mobile visits and customer details. See [deployment verification](docs/deployment.md#production-verification) and the [dated scheduling review](docs/visit-scheduling-review-2026-11-27.md).

![Mixed customer visit frequencies and complete route review](docs/media/scheduling-review.png)

### Previous action-menu update

All nine applicable listings now use a three-dot Actions menu with read-only View, Edit and confirmed status changes. The final action-menu regression passed **34 API tests and 79 browser checks**, with two duplicate timing checks skipped. See the [27 November action-menu review](docs/action-menu-review-2026-11-27.md).

![Three-dot record menu](docs/media/action-menu.png)

## Tests and recorded results

```bash
npm test
npm run build
npx playwright install chromium
npm run test:chromium
```

Earlier Chromium review, **26 November 2026** (the action-menu update above has newer results):

| Check                                    | Result                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| TypeScript and production/PWA build      | Passed                                                                        |
| API checks                               | 28 passed                                                                     |
| Desktop, phone and tablet browser checks | 64 passed, 0 failed, 2 duplicate timing cases skipped                         |
| Live administrator modules               | Seven reviewed; no page errors or automated accessibility violations detected |
| Warm-shell plan loading on simulated 3G  | 1,537 ms                                                                      |
| Customer details opening                 | 105 ms                                                                        |

The network profile was 750 kbps down / 250 kbps up / 400 ms latency with five customers and a local backend. It does not establish cold-download or physical-device performance. One-handed field usability remains manual. See the [full review](docs/chromium-review-2026-11-26.md).

Browser tests start their own server on **4173** and reset only **`data/e2e-pglite/`**. Normal data is **`data/pglite/`**. Generated Chromium reports are at `playwright-report/chromium-review/index.html`; failure screenshots, video and traces remain local.

The earlier cross-engine matrix uses installed Chrome on desktop/phone and WebKit on tablet. Install Chrome and run `npx playwright install webkit`, then `npm run test:e2e` to execute it.

## Configuration and offline behavior

| Environment variable       | Default            | Purpose                                                 |
| -------------------------- | ------------------ | ------------------------------------------------------- |
| `HOST`                     | `127.0.0.1`        | Local bind address; use `0.0.0.0` for a physical phone   |
| `PORT`                     | `3001`             | Local server port                                       |
| `DATABASE_URL`             | Not set            | Hosted PostgreSQL connection string (server only)       |
| `PGLITE_PATH`              | `data/pglite`      | Local PostgreSQL-compatible store                       |
| `PG_POOL_MAX`              | `3`                | PostgreSQL connections per process/function instance    |
| `BUSINESS_TIMEZONE`        | `Asia/Kolkata`     | Company business date                                   |
| `DEMO_PASSWORD`            | `JourneyDemo!2026` | New-database seeding only                               |
| `DB_MIGRATE`               | `true`             | Set `false` when schema is applied explicitly           |
| `DB_SEED`                  | `true`             | Set `false` to skip demo seeding                        |
| `COOKIE_SECURE`            | `false`            | Enable behind HTTPS                                     |
| `LOGIN_RATE_LIMIT`         | `15`               | Login attempts per minute per IP                        |
| `APP_ORIGINS`              | Not set            | Extra allowed browser origins for the mobile client     |
| `CHROMIUM_EXECUTABLE_PATH` | Playwright browser | Optional installed Chromium override for review/capture |

The application reads environment variables; it does not automatically load `.env` files. Local runs bind to loopback. Production values are stored in Vercel; see [deployment.md](docs/deployment.md).

Downloaded visits can be recorded offline. Pending operations are persisted before queued feedback, and server operation IDs prevent duplicate orders. Conflicted edits stay available for export while independent visits continue syncing. Sign-out is blocked while work remains unsynced. Conflict reconciliation currently needs administrator/support review.

If a browser retains an earlier page, open **`/api/application-update`** on the same hostname (for example, `https://journey-plan-management.vercel.app/api/application-update`). Recovery preserves login cookies, IndexedDB and pending work. Do not clear browser storage while work is queued. See [operating notes](docs/OPERATIONS.md) for the full behavior and production boundaries.

## Optional OpenCode skills

```bash
npm ci --prefix .opencode
npm run opencode
```

The local launcher configures **Ponytail full**. Use `/journey-review` for the combined workflow. Supply your own AI provider configuration; credentials are not included.

- [Ponytail](https://github.com/DietrichGebert/ponytail): implementation and review workflow.
- [Unslop](https://github.com/heydamir/unslop), by Damir Sokolovsky: UI review guidance, CC BY 4.0.
- [Playwright CLI](https://github.com/microsoft/playwright-cli): browser inspection and test tooling.

See [third-party notices](THIRD_PARTY_NOTICES.md). Databases, original assignment attachments, browser profiles, tokens, generated local reports and dependency folders are excluded from Git.
