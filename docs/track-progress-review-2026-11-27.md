# Track Progress review - 27 November 2026

Update 3 is implemented locally. Functional scope and business rules are documented in [Track Progress](track-progress.md).

## Implemented behavior

- Inclusive From Date / To Date filters, customer name/code search and Route, Salesperson, Journey Plan, Visit Frequency and Visit outcome selection.
- Search applies filters; Reset restores today's unfiltered report; Refresh reloads applied filters. Visible tabs refresh every 30 seconds and on browser focus.
- Total Visits, Visited, Pending, Missed, Zero Sales, Total Sales and Visit Completion all derive from the matching visits.
- Completion counts Visited + Zero Sales; Pending and Missed are excluded. Empty results show 0%.
- Sortable columns, 10/25/50-row pagination and CSV export of all matching rows across pages.
- Shared three-dot menu: View Visit, View Sales Order and View Visit Notes. Details are read-only and include notes, saved order lines and timestamps.
- Daily, Weekly and Monthly tracking uses saved visit recurrence snapshots. Archived routes, inactive customers/employees and historical visit records remain available to administrators.

## Verification

| Check                                           | Actual result                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Full server/calendar regression                 | 54 passed, 0 failed; 189.0 seconds                                                             |
| Final dedicated Track Progress API rerun        | 7 passed, 0 failed; 54.9 seconds                                                               |
| Selected browser regression                     | 36 passed, 0 failed, 0 skipped; 326.6 seconds                                                  |
| Final isolated Track Progress matrix            | 9 passed, 0 failed, 0 skipped; 122.9 seconds                                                   |
| TypeScript and production/PWA build             | Passed                                                                                         |
| Automated accessibility and touch/layout checks | Passed in desktop, phone and tablet report scenarios                                           |
| Real existing localhost account                 | Login, new filters, historical report and read-only details passed in Chromium; no page errors |

The selected 36-check matrix covered shared action menus, Update 2 scheduling, executive/admin integration, admin accessibility and the new report workflows. It was not the entire browser suite. After the final metric-layout and sorting refinement, the isolated nine-case matrix verified all three new report scenarios on desktop, Pixel 7 and iPad Mini Chromium layouts. These are browser emulations.

Dedicated API cases cover the exact 70% / INR 8,500 example, multi-order aggregation, inclusive dates and all employees, inactive/historical records, combined and literal-safe filters, archived routes, actual saved-visit refreshes, authorization/invalid filters and large permitted order values. Browser cases verify draft/applied filters, Reset/Refresh, combined route/employee/plan/frequency selection, 12-row pagination, column sorting, CSV contents across pages, notes/orders/timestamps, synchronization visibility, empty results, date validation, keyboard menus, accessibility and minimum 44-pixel controls.

Commands: `npm test`, `npm run build`, `node --test tests/progress.test.js`, a selected four-file Chromium regression, and `node scripts/test-chromium.js tests/e2e/progress.spec.js --reporter=list,json,html --output=.review-assets/progress-isolated/artifacts`. The last command used `E2E_PORT=0`, a preinstalled Chromium executable, and separate JSON/HTML output paths. Automated tests used disposable synthetic databases.

Evidence:

- [Compact execution summary and individual final browser outcomes](evidence/track-progress-summary.json).
- Final raw results: `.review-assets/progress-isolated/results.json`.
- Final HTML report: `.review-assets/progress-isolated/html/index.html`.
- [Desktop summary screenshot](media/progress-summary.png), [phone screenshot](media/progress-phone.png) and [tablet screenshot](media/progress-tablet.png), copied from the passing isolated run.

The original selected-regression raw JSON/HTML and earlier shared-output screenshots were overwritten by concurrent test cleanup. Its 36-pass outcome and duration were observed before cleanup and are labelled as console/JSON observations in the compact summary. The final isolated raw report and screenshots are retained.

One intermediate final matrix had eight passes and one phone setup failure: the login document returned 404 while shared build output changed. A retry then encountered an occupied port, and another lost trace files during teardown. Concurrent workspace interference is the likely cause; it is not presented as a confirmed product defect. The harness now supports a free port and separate database via `E2E_PORT=0`; new report screenshots use each test's output directory. The final isolated nine-case run passed without those failures.

## Defects corrected

| Finding                                                                            | Severity / priority | Resolution and evidence                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing plan progress counted Missed visits as completed                          | High / P1           | Use Visited + Zero Sales. Synthetic 5 Visited / 2 Pending / 1 Missed / 2 Zero Sales sample verifies 70%, not 80%.                                                            |
| Existing plan totals were not narrowed by all table filters                        | High / P1           | SQL applies the same filters to the dataset; summaries and per-plan breakdowns derive from the resulting visits. API/browser checks verify zero-result and combined filters. |
| Integer multiplication could overflow for bulk order quantities allowed by the API | Medium / P2         | Cast quantity to bigint before multiplication. A permitted 10,000 x INR 9,999,999.99 order aggregates exactly without PostgreSQL integer overflow.                           |
| Global definition-list styling squeezed the new metric labels beside values        | Medium / P2         | Scope block layout to the report metrics and use responsive number typography. Genuine visual inspection found it; a layout assertion now checks values appear below labels. |
| Route/plan sorting initially compared only plan names                              | Medium / P2         | Sort by the displayed route then plan; date/time sorting uses date then time. Browser assertions use deliberately different route and plan name ordering.                    |

The first browser attempt was stopped after discovering stale customer-card locators and an exact label-text selector that included select-option text. Those are test-maintenance issues, separate from application defects. Tests now locate customer cards through their visible headings and selects through their accessible combobox names. Earlier traces/screenshots remain in `.review-assets/regressions/track-progress-initial/`; the later regression report is retained separately.

## Data, architecture and limits

The local application was restarted on port 3001. Before/after checks found the same 10 customers, 3 users, 4 plans and 24 customer visits. Chromium verified the current administrator login, every new filter, the historical range and read-only actions, with no page errors. No normal database reset or record edit was performed.

Filtering and summaries are server-side; sorting/pagination use the returned filtered dataset. Very large multi-year reporting has not been benchmarked. The browser checks use emulated devices, not physical one-handed field certification. No new Lighthouse, network timing or production hosting claim is made for this update. Existing deployment work and unrelated route-editor changes are preserved and are outside this report's functional scope.
