# Daily, Weekly and Monthly customer scheduling

The route wizard uses a frequency-first workflow. Each customer is assigned to exactly one frequency bucket — Daily, Weekly or Monthly — and a route may mix all three. Fortnightly is not supported. One row per route/customer keeps the existing duplicate-customer protection and one visit per customer per route/date.

| Frequency | Configuration                               | Eligible dates                                    |
| --------- | ------------------------------------------- | ------------------------------------------------- |
| Daily     | No additional selection                     | Every calendar day inside route validity          |
| Weekly    | One or more weekdays, Monday through Sunday | Selected weekdays every week                      |
| Monthly   | One or more dates, 1–31                     | Those dates each month; missing dates are skipped |

Monthly date 31 does not roll to the last day of a shorter month. Date 29 is skipped in February of a non-leap year and occurs on 29 February in a leap year.

## Configure a route

1. **Basic information.** Enter the route name/code, validity dates, Country, State and City, then choose the company, warehouse, vehicle, employee role and primary employee.
2. **Frequency and customers.** Choose the Daily, Weekly or Monthly tab and add customers with the searchable picker. Each tab keeps its own list and count when switching. A customer already used by another frequency is shown as selected and cannot be added twice; remove the customer from its current bucket before moving it.
3. **Schedule.** Configure each bucket separately:
   - **Daily** — every customer is due every day. Set visit time, duration, priority and sequence.
   - **Weekly** — use the Monday–Sunday cards to add customers to individual days. Different customers can have different weekday sets; selections are not copied to the whole route by default. Each day card shows its customer count and the weekly timing table lists only that day's customers.
   - **Monthly** — use the 1–31 date grid to add customers to individual dates. Each date cell shows its count, and the selected-date panel lists only that date's customers. Different customers can have different monthly dates.
   - **Timing bar** — set the first visit time and optionally **Apply time to all** to copy that start time to every selected customer. The preview date shows which customers are due and the calculated finish time. Times are compacted using only the customers due on that date.
   - **Sequence** — move customers earlier or later, change duration (1–480 minutes) and priority, or remove a customer from the schedule. Weekly and monthly selections can be edited independently per customer.
4. **Review.** Inspect the route details including location, the Daily/Weekly/Monthly counts, a separate summary for each bucket, and the complete customer timing table. Use the edit links to return to a step, then save the route.

Saving materializes the initial route customers and their explicit frequency selections. The route directory shows all frequencies actually used, for example **Daily, Weekly, Monthly**, rather than a single default label.

## Journey Plan generation

- Plans are materialized automatically when an executive opens today's visits or an administrator opens the relevant dashboard/date. A paid scheduler is not needed.
- The configured server business timezone determines today; the default is Asia/Kolkata.
- Only active, unarchived routes within inclusive Valid From/Valid To dates and assigned to an active salesperson generate plans.
- Only active customers whose recurrence is due on the requested date are included.
- Explicit one-day Journey Plans remain date-specific assignments. They do not inherit an unrelated recurring route; eligible unplanned visits remain an explicit executive action.
- A non-empty configured route with no customers due does not produce an active empty assignment. Intentionally empty routes and explicitly created empty one-day plans retain their existing empty-state behavior.
- The executive's query returns only today's dated assignments. An administrator's future preview does not appear in the executive's current-day list.
- One route/date assignment and one customer within that assignment are protected by database uniqueness. Generation locks the route row and uses a transaction, so concurrent refreshes cannot duplicate visits.
- Due visits retain the route sequence. Times are compacted from the start time using only that date's due visits; unavailable customers do not reserve a time slot. Travel time remains outside the model.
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
