# Action-menu implementation and verification — 27 November 2026

> Deployment status: superseded by the production deployment later on 27 November 2026. The web application is live at https://journey-plan-management.vercel.app on Vercel with Neon PostgreSQL, and the Expo client is in `mobile/`. See [deployment.md](deployment.md). The local results below remain the evidence for this update.

## Result

Implemented the shared three-dot Actions menu across Routes, Journey Plans, Customers, Users and all five master types. The current local application was restarted and reviewed in Chromium using the existing administrator credentials. Those credentials were preserved, not reset or copied into documentation.

| Check                                                              | Actual result                                                                                                    |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| TypeScript, production build, asset compression and PWA generation | Passed                                                                                                           |
| Full API regression                                                | 34 passed; 0 failed                                                                                              |
| Additional API rerun after identifier-validation hardening         | 6 passed; 0 failed; these repeat cases included in the 34                                                        |
| Final Chromium regression                                          | 79 passed; 0 failed; 2 intentionally skipped                                                                     |
| Unexpected / flaky browser cases                                   | 0 / 0                                                                                                            |
| Final browser-suite duration                                       | 285.8 seconds                                                                                                    |
| New action-menu browser workflows                                  | 5 workflows × 3 layouts = 15 passing cases, included in the 79                                                   |
| Fixed Journey Plan mobile/tablet workflow                          | Separate focused rerun passed in all 3 layouts before the final suite                                            |
| Actual localhost review after restart                              | All 7 admin modules opened, no page errors or automated accessibility violations detected; login survived reload |
| Live plan-details endpoint                                         | HTTP 200 after restart; earlier process returned 404                                                             |

Chromium 158.0.8127.18 was used with Playwright Test 1.65.1 and desktop, Pixel 7 and iPad Mini layouts. These are browser emulations, not physical device certification. Two duplicate timing cases are skipped on phone/tablet; the timing check runs on desktop.

## Behavior verified

- Read-only View dialogs have no editable inputs and show the relevant full record context. Plan views include customers, outcomes, notes and orders.
- Edit opens the existing forms or route wizard. Status is changed separately through the confirmation workflow.
- Active rows offer Deactivate; inactive rows offer Activate. Cancelling leaves the row unchanged. Successful changes refresh the row and display feedback.
- All five master types use the same menu and confirmation controls. Active dependencies block unsafe master deactivation with a visible error.
- Administrators cannot deactivate their own account. Deactivating another user invalidates that user's session. Van Sales users are denied the management APIs.
- Customer and route deactivation retain recorded visits, notes and orders.
- Explicitly deactivated generated plans stay paused after refresh. Their inactive parent route must be activated before the plan can be reactivated.
- Recorded one-day plans can be renamed; date, assignee and customer changes are rejected once visit history exists. Generated assignments are edited through their parent route.
- Menu triggers/items meet 44 × 44 CSS-pixel bounds. Keyboard navigation, Escape, cancellation, read-only dialogs and automated accessibility checks passed.
- Tables scroll within their containers instead of widening the phone/tablet document. Menus render outside the scrolling table to avoid clipping.

## Defects and corrections

| Finding                                                                                                        | Severity / priority                                  | Correction and evidence                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New Journey Plan listing expanded its grid track on phone/tablet, making its action menu unreliable to reach   | High / P1                                            | Set grid children to `min-width: 0`; added an explicit document-overflow assertion. Before-fix phone/tablet screenshots/traces were preserved. Focused rerun and final full suite passed. |
| A deactivated generated plan could be automatically reactivated by route generation                            | Medium / P2, identified during implementation review | Added a persistent `manually_paused` flag. API regression proves a paused plan remains absent after refresh and can be intentionally reactivated.                                         |
| Existing server process did not have the new plan-detail/status routes                                         | High / P1 for local manual verification              | Preserved existing records and credentials in the local PostgreSQL-compatible store and restarted the current backend; authenticated detail endpoint now returns HTTP 200.                |
| Browser test teardown could hang while attempting Windows process-tree termination in the restricted workspace | Tooling / P2                                         | Chromium runner owns the isolated test server in-process and closes it after the CLI exits. The final run exited normally and wrote HTML/JSON reports.                                    |
| Test attempted an account switch without signing out                                                           | Test setup, not a product defect                     | Added sign-out before the second login. Corrected test and full regression passed.                                                                                                        |

## Existing-data preservation

The earlier server used SQLite. A consistent SQLite backup was taken before copying into an empty local PGlite store. The importer verified every table count and preserved IDs, password hashes, session hashes, visits, orders and operation replay records. It refuses a non-empty destination or an unmapped source table/column.

| Record                            | Imported count |
| --------------------------------- | -------------- |
| Master records                    | 5              |
| Users                             | 3              |
| Sessions                          | 9              |
| Customers                         | 10             |
| Route templates / route customers | 1 / 10         |
| Dated plans / visits              | 3 / 14         |
| Orders / operation results        | 2 / 3          |

The original SQLite file and consistent backup remain under ignored `data/`. The normal local application now uses `data/pglite`. Eligible routes can generate additional dated assignments when a new working day is accessed; the live plan count subsequently became 4. That is generation of a new assignment, not loss or replacement of imported records.

`scripts/import-local-sqlite.js` performed the import and asserted the counts. The deployed application must use hosted PostgreSQL; this local PGlite copy is not a Vercel persistence solution.

## Performance observations

| Measurement                                    | Final observation |
| ---------------------------------------------- | ----------------- |
| Login submission to visible five-customer plan | 1,470 ms          |
| Customer selection to visible details          | 118 ms            |

Profile: warm application shell, five customers, local backend, 750 kbps down / 250 kbps up / 400 ms latency and no CPU throttle. These individual measurements meet the stated 2-second and 1-second interaction targets under that profile. Cold downloads, remote database latency, real radios and physical one-handed usability remain unmeasured. No Lighthouse score or production result is claimed.

## Evidence and reproduction

- [Committed final result summary](evidence/action-menu-summary.json)
- [Shared-menu screenshot](media/action-menu.png)
- [Updated public screenshots and walkthrough videos](media/README.md), generated from a separate in-memory demo
- Local interactive report: `playwright-report/chromium-review/index.html`
- Local raw report: `test-results/chromium-review/results.json`
- Preserved before-fix artifacts: `.review-assets/regressions/action-menus/`
- Actual localhost screenshots and review JSON: `.review-assets/chromium-review/`

```powershell
npm.cmd run build
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run test:chromium
npm.cmd run capture:demo
```

Set `CHROMIUM_EXECUTABLE_PATH` if deliberately using an already installed Chromium build. Test fixtures and media capture explicitly avoid any hosted `DATABASE_URL`; test resets never target the normal application store.

## Publication and deployment boundary

This report covers the local action-menu update and its current PostgreSQL-compatible backend. It does not certify a hosted PostgreSQL instance or a Vercel deployment. The Vercel access check was rejected by automatic approval review because the reviewer's usage limit had been reached. Deployment, production smoke tests and further GitHub publication were not completed in this update. Existing Vercel/native-mobile preparation files in the workspace were preserved and are not represented as verified production work.
