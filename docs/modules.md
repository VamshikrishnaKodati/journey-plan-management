# Feature checklist and module boundaries

The PDF, Word reference, all eight supplied screenshots, and the user's confirmation define this implementation. The source screens expand the original daily-plan assignment into a complete route-management workflow. Displayed demonstration counts are not hardcoded.

| Module | Implemented behavior | Source / reason |
| --- | --- | --- |
| Administration shell | Dark sidebar, Dashboard, Customers, Users, Routes, Track Progress, Daily Plans, Master data, identity and logout | Shared application screenshots; modules stay independently navigable |
| Record actions | Shared three-dot Actions menu, read-only View, existing Edit flows, confirmed activation/deactivation, permission checks and historical preservation across nine applicable modules | [Update 1 details](action-menus.md) |
| Dashboard | Six live summary cards; visit breakdown; today's assignments; recent activity; navigation to underlying records | Dashboard screenshot; counts derive from database records |
| Customers | Search by name/code/address; create/edit; active status; address, contact, company, stockist and customer-context fields | Customer screenshot and PDF test data |
| CSV | Template, row preview/validation, duplicate detection, atomic confirmed import, export with spreadsheet formula escaping | Customer screenshot controls; safe bulk maintenance |
| Users | Create/edit accounts, access roles, employee roles, password changes and account deactivation | Users navigation, PDF roles, assignment selectors |
| Master data | Companies, warehouses, vehicles, employee roles and stockists; edit and safe deactivation | Route/company dependencies and Word stockist details |
| Route directory | Searchable route table with code/company/validity/frequency/status/assignee; create/edit/delete | Route-list screenshot |
| Basic route information | Name/code; validity dates; Country/State/City; active status; company-dependent warehouse/vehicle; role-dependent primary employee | Word and route-creation screenshots |
| Four-step wizard | Basic Information, Frequency and customers, Schedule, Review; Back/Next; retained values and validation | Route-creation screenshots |
| Route customers | Company-scoped compact checkbox selection, search/assignment filters, bulk selection and direct frequency moves; unique customers and drag/menu ordering | [Route UI review](route-ui-review-2026-11-27.md) |
| Scheduling | Daily/Weekly/Monthly controls, weekday tabs and seven-column monthly grid; compact timing table; saved weekday/date clocks; sequential reset; combined dated preview and matching generation; conflict checks across validity | [Scheduling rules](visit-scheduling.md) and [UI evidence](route-ui-review-2026-11-27.md) |
| Review and maintenance | Configuration summary; edit; deactivate/reactivate; archive deletion with preserved visits | Review step and route-list actions |
| Dated Journey Plans | Idempotent generation for eligible routes; explicit one-day plans remain supported | PDF dates plus route validity/frequency |
| Mobile route overview | Route selector, total/visited/remaining counters, completion, refresh and stop sequence | Mobile screenshot |
| Mobile customer list | Name/code/address search, Pending/Visited/Missed/Zero Sales/Unplanned filters, customer cards and schedule details | Mobile screenshot and Word |
| Map | Coordinate markers, visit selection, attribution, missing-location and unavailable-tile states | Word Map View |
| Customer detail | Stockist, sector/town, categories, contact, frequency, schedule, priority, last order and average order | Word customer details |
| Visit recording | Notes, completion/status, one-item sales order records, exact prices and order history | PDF FR-4 |
| Track Progress | Inclusive date range; customer/route/salesperson/plan/frequency/outcome filters; matching sales/completion summaries; sorting/pagination; read-only three-dot visit, order and notes details; full filtered CSV | [Update 3 monitoring rules](track-progress.md) |
| Offline | Downloaded visits; durable notes/orders outbox; safe retries; independent synchronization around conflicts; draft preservation | PDF limited-connectivity requirement |
| Usability/performance | Responsive layouts, 44px buttons, high contrast, focus states, lazy admin/map code, compressed assets and indexed queries | PDF NFR-1–3 |
| Tests/evidence | API and browser scenarios, accessibility scans, screenshots, failure traces, and a test report | PDF deliverables |

## Code ownership

- `server/app.js`: application wiring, existing login/session/daily-visit/order endpoints and static delivery.
- `server/security.js`: password helpers, shared validation and transaction boundaries.
- `server/modules/schema.js`: additive, transactional schema migration and initial lookup records.
- `server/modules/catalog.js`: customers, CSV, users and supporting master data.
- `server/modules/routes.js`: route validation, generation, dashboard, tracking and unplanned visits.
- `src/modules/AdminWorkspace.tsx`: administration navigation and page composition.
- `src/modules/{Dashboard,Customers,Users,Masters,Routes,RouteWizard,Tracking}.tsx`: individual admin modules.
- `src/modules/{VisitMap,UnplannedVisit}.tsx`: mobile additions.
- `src/modules/common.tsx` and `models.ts`: shared UI helpers and typed module contracts.
- `src/components/{Sales,VisitDialog}.tsx`: existing mobile visit flow and details; `Admin.tsx` retains explicit Daily Plans.
- `src/data.ts`: existing browser persistence and synchronization, reused for generated and unplanned visits.
- `tests/modules.test.js`, `tests/e2e/modules.spec.js`: module coverage. Existing assignment and regression checks remain in place; browser fixtures are shared in `tests/e2e/fixtures.js`.

## Forward-engineered business rules

1. **Generation:** routes generate dated plans on access to Today's Journey, dashboard, or a selected current/future tracking date. The unique `(route_id, date)` index prevents duplicate generation. No permanently running scheduler is needed to display the correct plan on login.
2. **Frequency:** each customer has exactly one frequency per route. Daily means every calendar day in the validity range. Weekly means that customer's selected weekdays in that range. Monthly means that customer's selected dates. Weekly and monthly selections are configured per customer and are not copied to the whole route by default. Date comparisons use the configured business timezone.
3. **Timing:** the first visit starts at route start time; later times add prior visit durations. Duration is 1–480 minutes, priorities are Low/Normal/High, and schedules cannot cross midnight. Travel time is not inferred from unknown traffic or geocoding data.
4. **Assignment conflicts:** overlapping time windows for the same employee are rejected when validity dates and selected weekdays intersect. Different time windows are allowed.
5. **History:** current and historical generated visits retain their original assignment/customer sequence/schedule. Changes regenerate future unvisited snapshots. Deactivation and archive cancel current/future access while retaining recorded history.
6. **Deletion:** the reference's Delete action archives the route and cancels access rather than erasing recorded visits/orders. Codes are not recycled from archived routes.
7. **Masters:** warehouses, vehicles and stockists belong to a company. The employee must match the selected business role. Referenced master records cannot be deactivated in a way that strands active dependents.
8. **Import:** CSV imports create new customers; existing or repeated codes are rejected. Every row must pass validation before any row is committed. Company/stockist names or IDs can be supplied. Files are limited to 1 MB and 1,000 rows.
9. **Unplanned visits:** an active salesperson can add a previously unassigned active customer from an assigned plan's company. A connection is required to add the visit; downloaded visits can subsequently be recorded offline. The unplanned flag is separate from its pending/visited/missed/zero-sales outcome.
10. **Progress:** the field app's recorded counter includes visited, missed and zero-sales outcomes; remaining means pending. Track Progress visit completion specifically counts Visited + Zero Sales and excludes Pending/Missed. Its report includes draft/cancelled plans for historical inspection, with summaries narrowed by applied filters. Dashboard operating totals show active assignments.
11. **Customer status:** visit outcomes are separate from customer-account activation. Administrators maintain customer activation; sales users record visit status.
12. **Orders:** each recorded order is one described item with quantity and INR unit price. Last-order value and average order value are calculated from recorded orders. No product catalogue, inventory, tax, invoices, payment or live GPS rules were supplied.
13. **Maps:** coordinates are maintained in Customers. No invented geocoding is applied to real records. Opening the map requires a connection; the customer list remains available offline. If an already-open map loses its tiles, it retains a list fallback. Tiles are not bulk downloaded for offline use.

## Validated implementation references

- [Papa Parse documentation](https://www.papaparse.com/docs): header-based parsing, empty-row handling and `escapeFormulae` for exports.
- [SQLite ALTER TABLE](https://www.sqlite.org/lang_altertable.html) and [foreign keys](https://www.sqlite.org/foreignkeys.html): additive columns, explicit relationships and protected history.
- [Leaflet 1.9 examples](https://leafletjs.com/examples-v1/quick-start/): installed Leaflet 1.9.4 map and marker implementation.
- [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/): visible attribution, normal browser caching and no bulk/offline tile prefetch.

Physical sunlight/one-handed testing, physical network radios, cold-install performance, live base-map availability and production deployment capacity remain separate verification work. These are not replaced by browser emulation.

## Installed-client updates

Release **v2.0.0** adds a visible service-worker update prompt and `/api/app-version` release metadata. An installed legacy browser showing the original page can use `/api/application-update`, which bypasses the old offline navigation fallback, unregisters only the application's worker, and loads the latest dashboard without clearing saved business data. See [feature-verification.md](feature-verification.md) for the pasted-list audit and the upgrade regression evidence.
