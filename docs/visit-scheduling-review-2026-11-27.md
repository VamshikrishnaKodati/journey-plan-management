# Visit scheduling review - 27 November 2026

> Workflow status: the scheduling wizard was later reworked into frequency-first Daily/Weekly/Monthly buckets with day-wise weekly and date-wise monthly assignment, route location fields and separate review summaries. The results below describe the earlier default-frequency workflow and are retained as historical evidence. Current checks are in [test-report.md](test-report.md) and the current workflow is in [visit-scheduling.md](visit-scheduling.md).

> Deployment status: superseded by the production deployment later on 27 November 2026. The web application is live at https://journey-plan-management.vercel.app on Vercel with Neon PostgreSQL, and the Expo client is in `mobile/`. See [deployment.md](deployment.md). The local results below remain the evidence for this update.

Update 2 is implemented and verified locally. The original full browser report and focused rerun are retained separately; the results below distinguish them.

## Actual execution results

| Check                                             | Result                                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Server and calendar regression                    | 47 passed, 0 failed: 44 API/integration and 3 calendar checks                                                            |
| TypeScript and production/PWA build               | Passed                                                                                                                   |
| Full Chromium matrix                              | 84 passed, 1 overall-deadline failure, 2 intentional skips; 736.1 seconds                                                |
| Focused action-menu rerun                         | 1 passed in 28.0 seconds; unchanged assertions, 60-second case deadline                                                  |
| Distinct verified browser cases across those runs | 85 passed; 2 duplicate network-timing cases intentionally skipped                                                        |
| New scheduling browser workflows                  | 6 passed: two workflows on desktop, phone and tablet                                                                     |
| Simulated 3G, warm shell                          | Journey Plan 1,553 ms; customer details 144 ms                                                                           |
| Existing local application                        | Health/database healthy; current administrator login and saved legacy route editing verified in Chromium; no page errors |
| Data preservation                                 | Before/after: 10 customers, 4 plans, 24 stops and 2 orders; no business records changed during live verification         |

The full run had one failure, so it is not described as a single green run. That compound mobile test includes accessibility, keyboard interactions, View, Edit, cancellation and two status mutations. Its 30-second overall deadline expired during the last mutation. The focused rerun with a 60-second case deadline completed in 28.0 seconds; normal clicks and all assertions were retained. Original screenshot, trace, video and raw JSON remain available locally.

The timing profile was 750 kbps download, 250 kbps upload and 400 ms latency, with a warm application shell, five customers and a local backend. It does not measure hosted/cold-download performance. Browser device layouts were desktop Chromium, Pixel 7 and iPad Mini emulation in Chromium 158.0.8127.18, using Playwright Test 1.65.1. Physical one-handed use remains a manual check.

Evidence:

- [Execution summary and individual full-run outcomes](evidence/visit-scheduling-summary.json).
- Raw full results: `test-results/chromium-review/results.json`.
- Full HTML: `playwright-report/chromium-review/index.html`.
- Focused rerun: `test-results/scheduling-action-rerun/results.json`.
- Earlier mobile layout failure evidence: `.review-assets/regressions/visit-scheduling/`.
- [Complete schedule review screenshot](media/scheduling-review.png), [monthly controls](media/scheduling-monthly.png) and [phone view](media/scheduling-phone.png), captured from passing synthetic-data tests.

Commands: `npm test`, `npm run build`, `npm run test:chromium`; then `node scripts/test-chromium.js tests/e2e/actions.spec.js --project=mobile-chromium --grep "customer action menu supports" --reporter=list,json --output=test-results/scheduling-action-rerun/artifacts` with a separate JSON output path. No hosted database was used by automated tests.

## Implemented scope

Daily, Weekly and Monthly schedules can be configured per customer within one route. Weekly permits several weekdays; Monthly permits several dates. Missing dates are skipped. The route default, per-frequency customer counts, date preview, complete review summary, read-only View, saved Edit, and executive due-only assignments are implemented. Fortnightly is rejected.

See [scheduling rules](visit-scheduling.md) for the business decisions and module ownership.

## Regression coverage

- Daily/weekly/monthly eligibility in one route, with due-only sequential times.
- Multiple weekdays and month dates, leap years and missing dates without rollover.
- Inclusive validity, inactive routes and active salesperson requirements.
- Repeated and concurrent refreshes without duplicate route/date visits.
- Empty, duplicate, fractional and out-of-range recurrence selections.
- Monthly/weekly overlaps beyond the first week and non-overlapping monthly dates.
- Per-day duration validation that permits disjoint schedules.
- Saved edit round-trips, future previews becoming current, repeated no-occurrence refreshes and legacy preview migration.
- Browser frequency counts, complete review, stored editing, executive filtering and recurrence details.
- Phone/tablet responsiveness, keyboard/label accessibility and minimum touch targets.
- Existing authentication, visit actions, orders, offline/conflict recovery and action menus.

## Defects addressed

| Finding                                                                                                      | Severity / priority                      | Correction                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hidden absolute table labels extended the mobile layout viewport, shifting touch coordinates after scrolling | High / P1                                | The scrolling table is now their positioning container. Preserved failure traces, direct viewport measurements and normal-click reruns confirm the correction. |
| A cancelled no-occurrence future preview could reactivate as an empty assignment on a second refresh         | Medium / P2                              | Do not freeze/reactivate an empty inactive placeholder as an assigned current snapshot. A regression first failed, then passed for repeated refreshes.         |
| Legacy future previews had no generation-day metadata                                                        | Medium / P2                              | Backfill future previews during migration so revised schedules can refresh when that date arrives; current/historical snapshots remain intact.                 |
| Route-wide weekly validation could not model mixed monthly occurrences                                       | Existing limitation resolved by Update 2 | Normalize each customer's recurrence and evaluate actual calendar combinations for generation, overlaps and midnight validation.                               |

One focused browser attempt used the visible Close text instead of the existing accessible name Close customer details. The locator was corrected; no product change was needed for that test setup issue.

## Publication boundary

This review is local. It does not claim Vercel deployment, hosted-database verification, Lighthouse scores or physical one-handed usability certification. The earlier cloud publication attempt was rejected because automatic approval review reached its usage limit. This update does not claim a new GitHub push or cloud deployment.
