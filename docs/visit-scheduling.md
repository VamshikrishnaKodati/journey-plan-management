# Daily, Weekly and Monthly customer scheduling

The route wizard uses a frequency-first workflow. Each customer is assigned to exactly one frequency bucket — Daily, Weekly or Monthly — and a route may mix all three. Fortnightly is not supported. One row per route/customer keeps the existing duplicate-customer protection and one visit per customer per route/date.

| Frequency | Configuration                               | Eligible dates                                    |
| --------- | ------------------------------------------- | ------------------------------------------------- |
| Daily     | No additional selection                     | Every calendar day inside route validity          |
| Weekly    | One or more weekdays, Monday through Sunday | Selected weekdays every week                      |
| Monthly   | One or more dates, 1–31                     | Those dates each month; missing dates are skipped |

Monthly date 31 does not roll to the last day of a shorter month. Date 29 is skipped in February of a non-leap year and occurs on 29 February in a leap year.

## Configure a route

1. **Basic information:** enter route name/code, validity, location and employee/company assignments.
2. **Frequency and customers:** choose a prominent Daily/Weekly/Monthly card and select compact checkbox rows. Search name/code/address, filter by current assignment, or select all matching customers. Checking a customer assigned elsewhere moves it to the selected frequency. Counts remain unique.
3. **Schedule:** use Daily's compact table, a selected weekly weekday tab, or a date in the seven-column monthly grid. Add customers to individual days/dates in the same panel as their timing table. Assigned days/dates are highlighted.
4. Open a customer's three-dot **Edit Timing** menu to set an automatic or explicit recurring time, duration and priority. Weekly times can differ by weekday; monthly times can differ by month date. Use drag-and-drop or Move Earlier/Later to reorder the shared frequency sequence.
5. **Apply Time to All** sets the route start, clears custom timing overrides and rebuilds sequential times using visit duration. It does not assign an identical time to every visit.
6. Inspect the combined **Journey Plan preview** for a specific date. It includes only due customers across all three frequencies, with a continuous sequence and expected finish time. Next validates missing selections, overlapping clocks and midnight boundaries across the full validity range.
7. **Review** shows route details, the complete recurring schedules, custom timing overrides and the dated combined preview. Save, or return to an earlier step with values retained.

The read-only directory View retains schedule summaries; Edit restores the saved configuration. Today's and historical visits remain snapshots. See the [UI acceptance checklist and actual evidence](route-ui-review-2026-11-27.md) for this refinement.

## Journey Plan generation

- Plans are materialized automatically when an executive opens today's visits or an administrator opens the relevant dashboard/date. A paid scheduler is not needed.
- The configured server business timezone determines today; the default is Asia/Kolkata.
- Only active, unarchived routes within inclusive Valid From/Valid To dates and assigned to an active salesperson generate plans.
- Only active customers whose recurrence is due on the requested date are included.
- Explicit one-day Journey Plans remain date-specific assignments. They do not inherit an unrelated recurring route; eligible unplanned visits remain an explicit executive action.
- A non-empty configured route with no customers due does not produce an active empty assignment. Intentionally empty routes and explicitly created empty one-day plans retain their existing empty-state behavior.
- The executive's query returns only today's dated assignments. An administrator's future preview does not appear in the executive's current-day list.
- One route/date assignment and one customer within that assignment are protected by database uniqueness. Generation locks the route row and uses a transaction, so concurrent refreshes cannot duplicate visits.
- Due visits retain the route sequence. Automatic times are compacted from the start time using only that date's due visits; explicit recurring clocks can leave deliberate gaps. Unavailable customers do not reserve a time slot. Travel time remains outside the model.
- New generated visits snapshot their recurrence description so the executive's detail view reflects the assignment rather than a generic customer-master frequency.

## Editing and preserving history

Existing Daily/Weekly routes retain their behavior. Added nullable customer schedule columns inherit their original route settings until explicitly saved. No accounts, plans, visits or orders are reset.

Today's already-generated assignments and historical visit records remain snapshots, consistent with the existing route-editing behavior. Schedule edits apply to future assignments. Unvisited future previews regenerate when the route changes, including when a preview created earlier becomes today's assignment. A revised schedule with no occurrence on that date makes that preview inactive instead of exposing stale customers. Explicitly paused plans remain paused.

## Validation and implementation

The server rejects unsupported frequencies, empty weekly/monthly selections, invalid ranges, non-integer selections, duplicate weekdays/dates and duplicate customers. Selection arrays are sorted before persistence. Overlap and midnight checks consider only visits that actually coincide on a calendar date, including monthly occurrences later than the first week.

Country, State and City are trimmed and limited to 100 characters. They are stored on the route template so the review, route directory and generated assignment context retain the configured location.

The shared calendar logic needs at most 217 weekday/date-of-month combinations. It checks representative real dates within the overlapping validity range; it does not assume every month has 31 days or approximate monthly recurrence as four weeks.

- `shared/visit-schedule.js` and its declarations: normalization, eligibility, readable summaries and representative calendar dates.
- `src/modules/RouteWizard.tsx`: location fields, frequency buckets, customer picker, day/date assignment, timing bar, sequence editing and separate review summaries.
- `src/modules/admin.css`: frequency tabs, weekday cards, monthly date grid, timing bar and schedule tables.
- `server/modules/routes.js`: route location and schedule validation, persistence and idempotent generation.
- `server/modules/schema.js`: additive PostgreSQL migrations for route location and route/customer schedules.
- `tests/scheduling.test.js`, `tests/visit-schedule.test.js`, `tests/e2e/scheduling.spec.js`: API, calendar and browser verification.

Local PGlite uses its documented [transaction callback API](https://pglite.dev/docs/api#transaction) to keep concurrent transaction work isolated. Hosted PostgreSQL continues to use a dedicated pooled client and route-row locking for each transaction.

Custom clocks are stored additively in `route_customers.visit_times`. Shared timeline logic validates real overlapping visits, including cross-frequency coincidences and peer-route intervals; a peer route may occupy a genuine gap. Empty maps preserve the legacy automatic sequence.
