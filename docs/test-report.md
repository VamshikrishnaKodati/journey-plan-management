# Journey Plan verification report

Latest UI review: [Route creation and schedule configuration, 27 November 2026](route-ui-review-2026-11-27.md): 55 baseline server/calendar checks plus 6 timing checks passed; 12 route browser cases passed, followed by 3 passing selection-layout reruns. The linked report records exact scope and evidence.

Latest module review: [Track Progress - Update 3, 27 November 2026](track-progress-review-2026-11-27.md). This includes date ranges, matching summaries, report export, read-only actions and mobile browser verification. Prior reports below retain their original scope and execution dates.

Production deployment update, 27 November 2026: the web application is live at **https://journey-plan-management.vercel.app** on Vercel with Neon PostgreSQL, and the Expo React Native client in `mobile/` type-checks and bundles. Production checks passed for `/api/health` (`database: ok`), login, `/api/today` for both sales accounts, static asset caching and automated axe scans (0 violations on dashboard, customers, mobile visits and customer details). The current local suite passes **55 server/calendar checks**. See [deployment.md](deployment.md#production-verification) for the exact evidence.

Latest local update: the route wizard was reworked on 27 November 2026 into frequency-first Daily/Weekly/Monthly buckets with day-wise weekly and date-wise monthly assignment, route Country/State/City fields, **Apply time to all** and separate review summaries. **55 server/calendar checks passed**, including a new route-location round-trip test. The full browser suite passed **94 checks with 2 intentional skips and 0 failures** across desktop Chrome, Pixel 7 Chrome and iPad Mini WebKit in 13.8 minutes. The earlier [Update 2 scheduling report](visit-scheduling-review-2026-11-27.md) retains its original 47-check and 85-browser-case results.

Previous local update: [action-menu implementation and verification, 27 November 2026](action-menu-review-2026-11-27.md), including 34 API checks and 79 passing browser checks. Historical results below are retained separately.

The follow-up requested with the user's current administrator credentials is recorded separately in [Chromium assignment review, 26 November 2026](chromium-review-2026-11-26.md). The results below retain the earlier Chrome/WebKit verification history.

Date: 26 November 2026. Local implementation, Windows / Node 25.2.0. Sources: the supplied Journey Plan PDF, DOCX reference screens and all eight application screenshots. SSGA is excluded following the user's correction. The complete expanded feature checklist and rules are in [modules.md](modules.md).

## Final results

| Check                                          | Result                                                                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript validation and production/PWA build | Passed                                                                                                                                          |
| Release                                        | v2.0.0                                                                                                                                          |
| API tests                                      | 28 passed, 0 failed                                                                                                                             |
| Browser tests                                  | 64 passed, 0 failed, 2 intentionally skipped                                                                                                    |
| Browser suite duration                         | 261.3 seconds                                                                                                                                   |
| Legacy offline-client upgrade                  | Passed in desktop Chrome, mobile Chrome and tablet WebKit; login and pending IndexedDB notes preserved                                          |
| Live localhost verification                    | Recovery URL opened the actual v2.0.0 dashboard and all seven module navigation entries with the user's existing records                        |
| Flaky tests / unexpected results               | 0 / 0                                                                                                                                           |
| Accessibility                                  | No automated WCAG A/AA violations detected on login, customer list, visit dialog or the six admin modules scanned in all three browser projects |
| OpenCode                                       | Version 1.19.4 loaded project-local Ponytail plugin and slash commands; full mode configured                                                    |
| Playwright CLI                                 | Opened the real local application, completed administrator login, captured screenshot, and closed the session                                   |

Browser projects: desktop Chrome, Pixel 7 emulation in Chrome, and iPad Mini emulation in WebKit 27.2. These are actual browser engines with emulated device characteristics, not physical phone/tablet certification. The two skips are the duplicate network-timing case in the mobile and tablet projects; that case runs in desktop Chromium using CDP network shaping.

Commands executed successfully:

```text
npm run build
npm test
npm run test:e2e
```

Both dependency manifests were checked against their lockfiles. Playwright CLI 0.1.25, Playwright Test 1.65.1 and Ponytail 5.3.3 are pinned to the verified versions.

## Assignment scenario coverage

| Scenario | Executed check                                                                 | Outcome                                                                                  |
| -------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| TS-001   | Administrator creates and activates a plan with five customers and an assignee | Passed in all three browser projects                                                     |
| TS-002   | Assigned salesperson signs in and sees today's customers                       | Passed in all three projects                                                             |
| TS-003   | Mobile customer cards show essential customer data                             | Passed in all three projects                                                             |
| TS-004   | Customer details include address, phone, code and route                        | Passed in all three projects                                                             |
| TS-005   | Visit completion, notes and order survive reload                               | Passed in all three projects                                                             |
| TS-006   | No assignment and an assigned empty plan have different states                 | Passed in all three projects                                                             |
| TS-007   | Future assignment does not leak into today's visits                            | Passed in all three projects                                                             |
| TS-008   | No page overflow at 320, 390, 768 and 1280 CSS-pixel widths                    | Passed in all three projects                                                             |
| TS-009   | Physical one-handed field usability                                            | Not executed; requires real devices and a human field assessment                         |
| TS-010   | Visible button targets have minimum 44×44 CSS-pixel bounds                     | Passed in all three projects; labelled checkbox areas and inputs also reviewed in source |

Additional tests cover administrator-only endpoints, salesperson assignment isolation, invalid login, invalid dates and customer IDs, duplicate customers, draft activation, exact decimal prices, order retry idempotency, stale edit versions, inactive dates, logout invalidation, offline reload/reconnection, concurrent-edit recovery, saving during a slow synchronization request, independent synchronization after conflicts, and concurrent updates while a visit editor is open.

## Performance observations

| Measurement                                            | Final observation              | Requirement                    | Result                          |
| ------------------------------------------------------ | ------------------------------ | ------------------------------ | ------------------------------- |
| Login submission to visible five-customer Journey Plan | 1,558 ms                       | Within 2,000 ms on 3G          | Passed under the stated profile |
| Customer card tap to visible details dialog            | 151 ms                         | Within 1,000 ms                | Passed                          |
| Main JavaScript artifact                               | 349.99 kB raw / 110.55 kB gzip | No source document size budget | Observed                        |
| Main stylesheet                                        | 23.16 kB raw / 5.53 kB gzip    | No source document size budget | Observed                        |
| Admin module JavaScript                                | 45.62 kB raw / 12.47 kB gzip   | Loaded on demand               | Observed                        |
| Map module JavaScript                                  | 151.40 kB raw / 44.21 kB gzip  | Loaded on demand               | Observed                        |

Profile: **750 kbps download, 250 kbps upload, 400 ms latency, five customers, already-loaded application shell, local backend, no CPU throttling**. Timings include the browser test's interaction/assertion overhead. They are individual observations, not percentiles or a capacity benchmark. Cold installation/download, packet loss, physical radios, low-end CPU, deployment distance and much larger datasets remain unmeasured.

Performance measures implemented: build-time Brotli/gzip, long-lived caching for hashed assets, no-cache application entry/service worker, indexed assignment/date and order lookups, preloaded customer details, and an IndexedDB cache for offline reads. Authenticated API responses use `no-store`.

Administration, map and CSV chunks are excluded from the mobile shell's initial precache and cached when requested. Opening map view requires connectivity; the customer list remains usable offline.

## Expanded module verification

All of these browser workflows passed in desktop Chrome, mobile Chrome and tablet WebKit:

- Live dashboard counts and navigation to every admin module.
- Four-step route creation, role/employee/company selection, customer selection, sequence changes, duration/priority, review, save, edit and mobile schedule visibility.
- Customer create/edit, coordinates/stockist fields, invalid CSV preview, confirmed valid import and CSV download.
- Company/warehouse creation, employee provisioning and account deactivation.
- Map markers with minimum 44px targets, rich customer context, unplanned visits, visit recording and administrator tracking of the recorded result.
- Administrator responsive layouts, automated accessibility scans, and recovery from expired sessions.

API coverage additionally verifies idempotent route generation, weekly/date eligibility, schedule overlap rejection, malformed input, company relationships, historical preservation, future regeneration, route activation/deactivation/archival, CSV atomicity and formula escaping, named CSV references, unique headers, account safeguards and company-scoped unplanned visits.

Map tests deliberately abort external tile requests to verify that markers, visit selection and the list fallback still work. They do not certify the live third-party tile service. Coordinates in these tests are synthetic test data in the isolated E2E database.

## Migration verification

A consistent pre-module SQLite backup was taken before schema changes. The existing application database retained **3 users, 10 customers, 2 plans, 4 stops and 2 orders**, matching the backup. The new lookup records and additive tables/columns were migrated without resetting business records. The restarted application returned HTTP 200 and successful authenticated responses for the live dashboard and catalog.

## Defects and corrections

| Finding                                                                                                                                   | Severity / priority                                     | Correction and verification                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A new local visit could be overwritten when an older slow refresh response arrived                                                        | High / P1, identified during implementation review      | Preserve pending fields when merging fresh server data; schedule another refresh when one is already running. Regression passed in all three browser projects.                                                                                                                       |
| A conflicted visit stopped all later queued work and prevented fresh customer data from downloading                                       | Medium / P2, reproduced by a failing browser regression | Retain the failed visit and its dependent edits; continue independent actions. Merge pending edits into fresh server data in an IndexedDB transaction. Regression passed in all three browser projects.                                                                              |
| An open form inherited a newer version during background refresh while still containing older notes, allowing an unintended overwrite     | High / P1, reproduced by a failing browser regression   | Preserve the selected visit's original version throughout editing; reject stale submissions while retaining the draft in the outbox. Regression passed in all three browser projects.                                                                                                |
| Initial browser fixtures accumulated plans across tests, making evidence noisy and tests dependent on earlier state                       | Test reliability / P2                                   | Reset only the dedicated E2E database before each case. All final cases execute with isolated business records.                                                                                                                                                                      |
| Rapid offline/online changes could skip a refresh when the connectivity indicator's state updates were batched                            | Medium / P2                                             | Subscribe synchronization directly to the browser online event. The background-refresh regression now waits for a real offline state and passes in all three projects.                                                                                                               |
| Expired administrator sessions could leave the UI showing an unusable signed-in workspace                                                 | Medium / P2                                             | Protected API 401 responses trigger sign-in while retaining pending offline work. Regression passed in all three projects.                                                                                                                                                           |
| First-time offline entry into an uncached map could fail to load its lazy module                                                          | Medium / P2                                             | Disable opening the map while offline, retain list access, and verify the guard in the offline workflow.                                                                                                                                                                             |
| Existing offline clients could retain the original screen after a server restart because the prompt update strategy had no visible prompt | High / P1                                               | Added a visible update prompt, public uncached release metadata, and `/api/application-update` outside the old navigation fallback. A regression reproduces the stale page before upgrading and verifies preserved login/localStorage/IndexedDB notes in all three browser projects. |

No unresolved product failures were observed in the executed checks. This does not establish that the product is defect-free or production-ready.

Tooling issues resolved during setup: sandboxed esbuild directory traversal required an approved build execution; an early browser download timed out and npm dependency consolidation changed its module path. Browser installation was retried after dependencies settled. Desktop/mobile testing used installed Chrome; WebKit installed successfully. The CLI's first approval review timed out; a later approved retry completed successfully.

New dropdown tests initially used exact implicit-label text that included option content; these were corrected to accessible combobox-role locators. The shared cross-file setup was converted to an automatic Playwright fixture so business records reset for every test, including after a worker reuses imported modules.

## Evidence

- [Interactive HTML report](../playwright-report/index.html)
- [Machine-readable result](../test-results/results.json)
- Administrator creation screenshot - `test-results/admin-desktop-chromium.png` (historical artifact no longer retained)
- New dashboard - `test-results/dashboard-desktop-chromium.png` (historical artifact no longer retained)
- [Actual localhost v2 dashboard with preserved records](../.review-assets/live-v2-dashboard.png)
- Dashboard after legacy-cache recovery - `test-results/updated-dashboard-desktop-chromium.png` (historical artifact no longer retained)
- Route review wizard - `test-results/route-review-desktop-chromium.png` (historical artifact no longer retained)
- Mobile administration dashboard - `test-results/dashboard-mobile-chromium.png` (historical artifact no longer retained)
- Progress tracking - `test-results/tracking-desktop-chromium.png` (historical artifact no longer retained)
- Phone customer list - `test-results/mobile-mobile-chromium.png` (historical artifact no longer retained)
- Phone customer details - `test-results/details-mobile-chromium.png` (historical artifact no longer retained)
- Historical tablet screenshot: `test-results/details-tablet-webkit.png` (not retained in the current artifact set). Current screenshots are in the [published media gallery](media/README.md).
- [Playwright CLI administrator screenshot](../.review-assets/cli-admin.png)
- [Before-fix conflict-blocking screenshot](../.review-assets/regressions/journey-a-conflicted-visit-98032-work-or-fresh-customer-data-desktop-chromium/test-failed-1.png)
- [Before-fix stale-editor screenshot](../.review-assets/regressions/journey-background-refresh-28b12-dit-from-an-open-visit-form-desktop-chromium/test-failed-1.png)

`test-results/` and `playwright-report/` are generated local artifacts. Failure screenshots, traces and videos are configured automatically. The two new regressions were first run against the previous build and both failed; those failure artifacts were preserved under `.review-assets/regressions/` before rerunning. Performance JSON is attached to its test in the HTML report. A rerun replaces the generated report/evidence, except the preserved before-fix artifacts.

## Field usability feedback and remaining verification

Customer names and labels remain readable without downloading fonts. Search accepts name, code or address; status is expressed in text as well as color. Customer information stays in a single column on phones. The dialog supports keyboard focus and a full-width save action. Status tabs scroll horizontally instead of shrinking into tiny targets. Pending synchronization and conflicts remain visible, and unresolved work can be exported. The admin sidebar becomes a menu on phones, wide tables scroll within their container, and company/role dependencies narrow route choices.

Real-device one-handed reach, glare/sunlight, screen-reader navigation, touch accuracy, native date pickers, browser storage eviction, and extended real mobile-network use still need manual evaluation. Automated accessibility scans cover common detectable issues, not a complete accessibility audit.

The pasted feature list was audited separately in [feature-verification.md](feature-verification.md), including a clear distinction between required features and optional recommendations that have not been implemented.

Before production, establish managed account provisioning, HTTPS and secure cookies, backup/retention, intended deployment capacity, offline-device policy and a support workflow for exported conflicts. The implementation records simple sales orders; catalogue, stock, tax, invoice/PDF and payment rules are not supplied Journey Plan requirements. See [requirements.md](requirements.md) for the explicitly adopted business decisions.
