# Verification against the pasted feature list

Source: the user's pasted **Journey Plan Management System — Feature List**, checked against the assignment documents, the supplied screens, the current source, and executed tests. Text under “Additional recommended features” is optional source material; it is not treated as an instruction to silently add those features.

## Why the old screen remained visible

The server contained the new modules, but the offline service worker used the **prompt** update strategy without a corresponding visible update prompt. An existing browser could keep loading the original cached HTML after a normal reload or server restart. Fresh-browser tests did not reproduce that installed-client state.

The application is now explicitly version **2.0.0**. The admin footer identifies this version. A visible update banner handles future releases without automatically discarding open forms.

**Recovery URL:** `http://localhost:3001/api/application-update`

This URL is deliberately under `/api/`, which the original offline worker excludes from its navigation fallback. It unregisters only this application's `sw.js` worker and navigates to the current application. It does not delete IndexedDB, localStorage, cookies, saved visits, orders or pending outbox entries. There is no instruction to clear all site data.

Release information is available at `/api/app-version`; it returns the version, build timestamp and `admin-modules-v2` feature marker with `Cache-Control: no-store`.

## Mandatory feature audit

| Pasted feature group | Current implementation / verification |
| --- | --- |
| Admin and Van Sales login | Separate accounts and role-based UI; session and login API tests |
| Role-based and user-specific plan access | Server checks both role and plan assignee; unauthorized access tests |
| Route name/code | Routes module and four-step wizard; unique-code validation |
| Country, state, city | Wizard fields persisted on the route and shown in review, directory and detail views |
| Valid-from/valid-to dates | Wizard fields; date eligibility and future/expired-route API tests |
| Company, warehouse, vehicle | Company-scoped selectors and server-side relationship validation |
| Role and primary employee | Business-role selector and matching active salesperson assignment |
| Multiple customers | Frequency buckets with searchable picker, sequence controls, duplicate prevention and route-generation checks |
| Specific scheduling dates | Daily Plans supports explicit dates; reusable routes support frequency-first Daily/Weekly/Monthly buckets with per-customer weekdays and month dates |
| Review before save | Dedicated Review wizard step with route/location, separate frequency summaries, customers and times |
| Save and activate | Active/inactive route configuration plus draft activation for explicit daily plans |
| Today's plan and scheduled customers | Assigned, eligible plans load on salesperson login; ordered customer cards show schedule information |
| Empty and future-plan states | Separate no-plan/empty-plan states; future assignments excluded from today |
| Name, code, zone, contact | Visible customer cards and detail fields |
| Customer search | Name, code and address search |
| Map View | Coordinate markers and visit selection, with missing-location/unavailable-tile fallback; opening map requires a connection |
| Pending, Visited, Missed, Zero Sales | Outcome filters and persisted visit status |
| Unplanned | Separate unplanned flag/filter and company-scoped online addition to today's assigned plan |
| Planned status | Explicit Planned/Unplanned badge in the detail header |
| Stockist, sector, town, categories, frequency, contact | Customer maintenance fields and mobile details; defaults display clearly when no value is supplied |
| Last order and average order amounts | Calculated from stored order records and displayed in INR |
| Complete visit and notes | Visit form, durable offline outbox and reload/reconnection tests |
| Sales order recording | Description, quantity, unit price and recorded order history; idempotency prevents retry duplicates |
| Update customer status | Sales users update visit outcome; administrators separately maintain customer-account activation. These are not conflated |
| Customer name/code/address/contact/location/route data | Customers directory and edit forms; CSV import/export; ten initial test customers |
| Shared APIs and database | Fastify endpoints and central PostgreSQL records (Neon in production, PGlite locally); IndexedDB stores downloaded client data and pending actions. The Expo client uses the same API |
| Mobile-first and responsive | Phone/tablet browser projects, 320/390/768/1280px layout checks and responsive admin navigation |
| 44px touch targets and accessibility | Button geometry tests, 44px map markers, labelled controls, focus states and automated accessibility scans |
| One-handed use and sunlight visibility | Layout/high-contrast implementation present; physical field assessment remains outstanding |
| Limited connectivity | Downloaded visits, notes/orders outbox, safe retry and conflict retention; administration and adding new unplanned visits require connectivity |
| 2-second plan / 1-second detail target | Measured in the stated warm-shell, five-customer, emulated 3G profile; cold-install and physical-radio performance are not certified |

The admin portal also includes the separately agreed Dashboard, Users, Master data and Track Progress modules from the shared application screenshots. See [modules.md](modules.md) for the complete expanded checklist and business rules.

## Optional recommendations from the pasted text

| Recommendation | Status |
| --- | --- |
| Offline storage/synchronization | Implemented |
| Duplicate order prevention | Implemented |
| Unauthorized plan-access prevention | Implemented |
| Daily progress dashboard | Implemented |
| Full system audit-log module | Not implemented; recorded visit timestamps/history are not presented as a full audit log |
| GPS-based visit verification | Not implemented; configured map coordinates do not verify physical attendance |
| Automatic route optimization | Not implemented; sequence is maintained by administrators |
| Journey Plan notifications | Not implemented; the application-update banner is not an assignment notification system |
| Structured missed-visit reason field | Not implemented; free-text visit notes are available |
| AI route recommendations | Not implemented |

## Upgrade regression evidence

The browser regression first installs a legacy offline worker and confirms that a normal reload still displays **Plan the next visit** after the server has switched to the new application. It then opens the recovery URL and checks the real Dashboard, module navigation, version footer, preserved login, preserved localStorage marker, and a preserved IndexedDB pending visit note. This runs in desktop Chrome, mobile Chrome and tablet WebKit.

The isolated browser test database is reset by the test fixtures. The user's application database is not reset. Screenshots and final execution totals are linked from [test-report.md](test-report.md).

Implementation follows the documented [Vite PWA React update prompt](https://vite-pwa-org.netlify.app/frameworks/react) and [Workbox service-worker update lifecycle](https://developer.chrome.com/docs/workbox/handling-service-worker-updates).

Chrome recovery follow-up: recovery now opens a no-store public HTML shell at /api/application-shell, which the legacy worker excludes from navigation caching. The regression retains a second old tab, reloads the recovered page, and verifies pending IndexedDB data and login remain intact. Validation: 28 API checks and 3 recovery browser checks passed.
