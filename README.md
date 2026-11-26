# Journey Plan Management

A Van Sales application for planning customer visits and recording field work. Administrators manage customers, employees and routes. Salespeople see today's assignments on mobile and can record downloaded visits when connectivity drops.

**React · TypeScript · Fastify · SQLite · IndexedDB · Playwright**

![Dashboard showing live route totals, visit progress and daily assignments](docs/media/dashboard.png)

## Start here

- [How we built it, step by step](docs/BUILD_GUIDE.md)
- [Complete features and module boundaries](docs/modules.md)
- [Requirements and business decisions](docs/requirements.md)
- [Latest Chromium test review](docs/chromium-review-2026-11-26.md)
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
| Routes         | Four-step wizard; validity, assignment, daily/weekly schedule, sequence, duration and priority    |
| Daily Plans    | Dated multi-customer assignments, drafts and activation                                           |
| Mobile visits  | Today's routes, counters, search, status filters, customer context and map markers                |
| Visit actions  | Notes, outcomes, simple sales orders and eligible unplanned visits                                |
| Track Progress | Date/employee/plan/outcome filters, visit details and CSV export                                  |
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

First startup creates `data/journey.sqlite`, ten sample customers, supporting master records and the following demo accounts. Reusable routes start empty. SQLite may emit Node's experimental API warning.

| Role                | Username          | Password on a new database |
| ------------------- | ----------------- | -------------------------- |
| Administrator       | `admin_test`      | `JourneyDemo!2026`         |
| Salesperson — Arun  | `vansales_test01` | `JourneyDemo!2026`         |
| Salesperson — Meera | `vansales_test02` | `JourneyDemo!2026`         |

These defaults apply only to a new database. Existing accounts keep their current passwords. Set `DEMO_PASSWORD` before first startup to choose a different seed password; changing it later does not reset existing accounts.

### Try the first workflow

1. Sign in as administrator and open **Routes → Create route**.
2. Enter a name/code and validity dates; choose the company, warehouse and vehicle.
3. Select **Van Sales Executive** and **Arun Kumar**.
4. Select customers, set their sequence and schedule, review, then save an active route.
5. Sign in as `vansales_test01`. An eligible route generates today's dated assignment.
6. Open a customer, add notes and a visit outcome, then save. Download the plan online before trying offline work.

For the original one-day assignment flow, use **Daily Plans**.

### Development

Run `npm run server` and `npm run dev` in separate terminals. Use Vite's printed URL. Offline reload requires the production build: `npm run build` followed by `npm start`.

## Architecture and technology choices

```mermaid
flowchart LR
  Admin[Administrator browser] --> UI[React and TypeScript]
  Sales[Salesperson mobile browser] --> UI
  UI --> API[Fastify API and cookie sessions]
  API --> DB[(SQLite)]
  UI <--> Outbox[(IndexedDB plans and outbox)]
  Worker[Workbox offline shell] --> UI
  Outbox -->|Replay pending work online| API
```

| Technology                | Why it fits                                                          |
| ------------------------- | -------------------------------------------------------------------- |
| React + TypeScript + Vite | Typed UI models, focused modules and a static application build      |
| Fastify                   | API routing, session checks and static delivery in one process       |
| SQLite                    | Durable transactional data without a separate local database service |
| Dexie / IndexedDB         | User-scoped downloaded plans and a persistent offline outbox         |
| Workbox / Vite PWA        | Offline shell, installation and visible update handling              |
| Leaflet                   | On-demand coordinate maps with a customer-list fallback              |
| Papa Parse                | CSV parsing, import preview and safe export                          |
| Playwright + axe-core     | Browser workflows, responsive/offline checks and accessibility scans |

```text
src/components/    Login, daily plans, mobile visits and visit editor
src/modules/       Dashboard, customers, users, routes, masters and tracking
src/data.ts        API access, IndexedDB and synchronization
server/app.js      Application wiring, sessions and daily visit APIs
server/modules/   Schema migrations, catalogs, routes and progress
tests/            API tests and browser scenarios
scripts/          Compression, demo capture and browser review
docs/             Build guide, requirements, reports and public media
.opencode/        Optional project-local coding tools and skills
```

## Tests and recorded results

```bash
npm test
npm run build
npx playwright install chromium
npm run test:chromium
```

Latest Chromium review, **26 November 2026**:

| Check                                    | Result                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| TypeScript and production/PWA build      | Passed                                                                        |
| API checks                               | 28 passed                                                                     |
| Desktop, phone and tablet browser checks | 64 passed, 0 failed, 2 duplicate timing cases skipped                         |
| Live administrator modules               | Seven reviewed; no page errors or automated accessibility violations detected |
| Warm-shell plan loading on simulated 3G  | 1,537 ms                                                                      |
| Customer details opening                 | 105 ms                                                                        |

The network profile was 750 kbps down / 250 kbps up / 400 ms latency with five customers and a local backend. It does not establish cold-download or physical-device performance. One-handed field usability remains manual. See the [full review](docs/chromium-review-2026-11-26.md).

Browser tests start their own server on **4173** and reset only **`data/e2e.sqlite`**. Normal data is **`data/journey.sqlite`**. Generated Chromium reports are at `playwright-report/chromium-review/index.html`; failure screenshots, video and traces remain local.

The earlier cross-engine matrix uses installed Chrome on desktop/phone and WebKit on tablet. Install Chrome and run `npx playwright install webkit`, then `npm run test:e2e` to execute it.

## Configuration and offline behavior

| Environment variable       | Default               | Purpose                                                 |
| -------------------------- | --------------------- | ------------------------------------------------------- |
| `PORT`                     | `3001`                | Local server port                                       |
| `DB_PATH`                  | `data/journey.sqlite` | Application database                                    |
| `BUSINESS_TIMEZONE`        | `Asia/Kolkata`        | Company business date                                   |
| `DEMO_PASSWORD`            | `JourneyDemo!2026`    | New-database seeding only                               |
| `COOKIE_SECURE`            | `false`               | Enable behind HTTPS                                     |
| `LOGIN_RATE_LIMIT`         | `15`                  | Login attempts per minute per IP                        |
| `CHROMIUM_EXECUTABLE_PATH` | Playwright browser    | Optional installed Chromium override for review/capture |

The application reads environment variables; it does not automatically load `.env` files. It binds to loopback. Publishing this repository does not deploy the application.

Downloaded visits can be recorded offline. Pending operations are persisted before queued feedback, and server operation IDs prevent duplicate orders. Conflicted edits stay available for export while independent visits continue syncing. Sign-out is blocked while work remains unsynced. Conflict reconciliation currently needs administrator/support review.

If a browser retains the earlier page, open **http://localhost:3001/api/application-update**, using your usual hostname. Recovery preserves login cookies, IndexedDB and pending work. Do not clear browser storage while work is queued. See [operating notes](docs/OPERATIONS.md) for the full behavior and production boundaries.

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
