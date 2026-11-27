# Route creation and schedule UI review - 27 November 2026

The supplied UI review is implemented in the existing four-step route wizard. Basic Information, Frequency and Customers, Schedule, and Review remain the only steps. The blue-and-white application styling is retained.

## Acceptance checklist

| Review ID | Implemented behavior                                                                              | Verification                                           |
| --------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| UI-01     | Prominent Daily/Weekly/Monthly selection cards with customer counts                               | Three-layout browser workflow                          |
| UI-02     | Compact checkbox rows with customer name, code and other-frequency badge                          | Row-height assertion and genuine screenshots           |
| UI-03     | Name/code/address search, assignment filter and select/deselect all matching customers            | Bulk/search browser checks                             |
| UI-04     | Checking a customer in another frequency moves the assignment without duplicate records           | Move, deselect and saved-customer checks               |
| UI-05     | Shared three-dot Edit Timing, Move Earlier, Move Later and Remove menu                            | Menu workflow and keyboard-accessible shared component |
| UI-06     | Native desktop drag-and-drop; touch pointer handling; menu reorder fallback                       | Actual desktop drag and phone/tablet menu reorder      |
| UI-07     | Compact schedule rows, duration text and one action trigger per row                               | Table layout and screenshots                           |
| UI-08     | Seven weekday tabs with counts                                                                    | Day-selection workflow                                 |
| UI-09     | Selected weekday's customers and timing share one table                                           | Per-day assignment and timing round-trip               |
| UI-10     | Monthly dates use seven columns                                                                   | Computed grid-column assertion                         |
| UI-11     | Assigned days/dates are tinted; selected day/date has a stronger blue indicator                   | Assignment counts, CSS states and screenshots          |
| UI-12     | Timing dialog saves individual recurring weekday/date times, duration and priority                | API persistence and generated-plan comparison          |
| UI-13     | Apply Time to All sets the route start, clears custom clocks and rebuilds sequential times        | Reset confirmation and resulting times checked         |
| UI-14     | Missing schedule selections and calendar conflicts are reported on Next                           | No premature alert; staged validation browser checks   |
| UI-15     | Combined date-wise preview shows frequency counts, eligible customers, sequence, times and finish | Preview equals generated dated assignment              |
| UI-16     | Conflicts checked across all occurring calendar combinations and other routes for the employee    | Beyond-preview conflict and real-gap API cases         |
| UI-17     | Visible schedule numbering starts at 1 for Daily, each weekday and each monthly date              | Browser sequence assertions                            |
| UI-18     | Sticky Back/Next controls and step position                                                       | In-viewport assertion in the selection workflow        |
| UI-19     | Priority is shown as full text in the row; its editor has a full-width selector                   | Edit/save workflow and compact table layout            |
| UI-20     | Existing blue/white palette, quiet borders and existing navigation preserved                      | Genuine desktop/mobile screenshots                     |

## Behavior decisions

Customer selection is scoped to the route company. Bulk selection affects only matching rows; checking a customer assigned to another frequency moves it and clears incompatible old days/dates/custom clocks. Duration and priority are retained on a direct move.

Daily rows use automatic sequential times unless explicitly edited. Weekly time overrides are saved separately for each selected weekday; monthly overrides are saved separately for each selected month date. Duration and priority belong to the customer within the route and apply across that customer's occurrences. Removing a weekday/date removes its timing override; removing its final occurrence leaves the customer selected, so Next asks for a replacement day/date.

Reordering changes the shared sequence within a frequency. Weekday/date tables number their visible customers from 1; the combined dated Journey Plan uses a single continuous sequence. Automatic visits follow the preceding eligible visit. Fixed custom times can create deliberate gaps, but cannot start before the route or overlap an earlier visit. Reorder or edit timing if a custom clock would conflict.

Apply Time to All does not give every customer the same clock time. It clears custom times and rebuilds eligible visits sequentially from the chosen route start using their durations. A success message explains the result.

The weekly/monthly table labels its example date because automatic monthly timing can depend on which weekly visits coincide that month. The combined preview uses the actual selected date. Missing monthly dates are skipped. Invalid combinations are checked throughout route validity, including dates beyond the visible preview.

## Architecture and data preservation

- `src/modules/RouteWizard.tsx`: existing wizard state, compact selection, per-day/date assignment and timing dialog.
- `src/modules/RouteScheduleTable.tsx`: shared compact timing table, reorder actions and combined Journey Plan preview.
- `src/modules/route-editor.css`: route-specific layout; no new UI dependency.
- `shared/visit-schedule.js`: shared calendar and timeline logic used by preview, validation and generation.
- `server/modules/routes.js`: validate timing overrides, persist them and use the same timeline when generating plans.
- `server/modules/schema.js`: additive `route_customers.visit_times` JSON-text column, default `{}`. Existing routes keep automatic timing.
- `server/modules/record-actions.js`: hydrate stored timing maps during activation validation.
- `tests/route-timing.test.js`: timing persistence, conflicts, gaps, validation and reactivation checks.
- `tests/e2e/scheduling.spec.js`: complete route-editor workflows; existing wizard regression updated in `modules.spec.js`.

Stored timing keys are `daily`, weekday numbers `0` through `6`, or month-date numbers `1` through `31`, depending on the customer's frequency. Only assigned day/date keys and valid 24-hour clocks are accepted. Existing current/historical visit snapshots remain intact; edits follow the existing future-generation rules.

Local Chromium inspection used the existing administrator account without saving record edits. Before/after counts remained **10 customers, 3 users, 4 plans, 24 stops and 2 orders**. The application was restarted on port 3001; existing credentials remain unchanged.

## Actual test results

| Check                                               | Actual result                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------- |
| Baseline full server/calendar suite                 | 55 passed, 0 failed; 160.3 seconds                                  |
| New timing suite                                    | 6 passed, 0 failed; 38.4 seconds                                    |
| Distinct server/calendar checks across those suites | 61 passed; these were executed as two recorded commands             |
| Desktop, phone and tablet route matrix              | 12 passed, 0 failed, 0 skipped; 143.6 seconds                       |
| Final compact-selection rerun after CSS correction  | 3 passed, 0 failed; 40.8 seconds; includes the row-height assertion |
| TypeScript and production/PWA build                 | Passed                                                              |
| Existing localhost account and legacy records       | Passed in Chromium; counts unchanged and no page errors             |

The twelve browser cases are four workflows on each of desktop Chromium, Pixel 7 emulation and iPad Mini emulation. The first verifies the established four-step route creation/editing flow. The new workflows verify bulk selection and frequency moves; drag/menu sequencing; duration/priority editing; Apply Time to All resetting custom clocks; recurrence persistence; local sequence numbers; combined preview matching generated assignments; future-date exclusion; validation deferred until Next; conflicts outside the preview date; seven-column monthly layout; minimum touch targets; and automated WCAG A/AA checks.

The final three-case rerun repeats the compact-selection workflow after correcting inherited label direction. It does not increase the distinct browser-case count to fifteen. The complete browser suite was not rerun; the selected matrix and all server/calendar files were covered, with the new timing suite run separately.

Evidence:

- [Execution summary and individual case outcomes](evidence/route-ui-summary.json).
- Raw route matrix and HTML: `.review-assets/route-ui-review-final/results.json` and `.review-assets/route-ui-review-final/html/index.html`.
- Final row-layout rerun: `.review-assets/route-ui-selection-final/results.json`.
- API logs: `.review-assets/route-ui-api-final.log` and `.review-assets/route-timing-api.log`.
- [Compact customer selection](media/route-customers-compact.png), [phone customer rows](media/route-customers-phone.png), [monthly scheduling](media/route-monthly-compact.png), and [combined date preview](media/route-combined-preview.png). Images come from passing tests with synthetic data.
- Existing-account inspection and counts: `.review-assets/route-ui-live-results.json`; private-record screenshots remain under ignored `.review-assets/`.

Commands executed: `npm run build`, `npm test`, `node --test tests/route-timing.test.js`, the selected Chromium route matrix, then the three-layout compact-selection rerun. Browser commands used `E2E_PORT=0`, disposable databases, preinstalled Chromium and isolated artifact/report paths. No normal application database was reset.

## Review findings corrected

The old frequency picker excluded customers already assigned elsewhere, forcing removal/re-add. Compact selection now moves one existing assignment and preserves uniqueness. Inline reorder/remove buttons and the priority selector inflated rows; these are now consolidated into a shared menu and timing dialog. Weekly day cards and the separate global timing table are replaced by a single selected-day table. Monthly dates have seven columns instead of automatic column counts. The old globally compacted preview could not persist individual clocks; additive per-occurrence timing maps now drive both preview and real generation.

During verification, the first run was stopped when the route-specific stylesheet had not been included and Next was outside the viewport. A later genuine visual review found that shared label styling still stacked compact customer rows vertically on phones. The route stylesheet now explicitly uses row direction; the focused final check asserts compact row height. Earlier interrupted runs are not presented as completed passes.

## Limits

Browser layouts emulate desktop, Pixel 7 and iPad Mini in Chromium. Native desktop drag and touch-device menu fallback are verified; physical touch-drag gestures and physical one-handed field use remain manual checks. Narrow screens can scroll a schedule table horizontally; the page itself must not overflow. The seven-column date control retains 44-pixel targets and can scroll within its own area on exceptionally narrow screens. No new deployment, Lighthouse score or network benchmark is claimed by this UI review.
