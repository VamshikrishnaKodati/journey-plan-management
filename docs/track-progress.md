# Track Progress - filters, completion and sales

Update 3 extends the existing monitoring module. It is read-only: its menu offers **View Visit**, **View Sales Order** and **View Visit Notes**. It has no record activation or editing actions.

## Monitor visits

1. Open **Track Progress** as an administrator.
2. Select inclusive **From Date** and **To Date**. Both default to today.
3. Optionally search customer name/code and select Route, Salesperson, Journey Plan, Visit Frequency or Visit outcome. Search is case-insensitive literal substring matching.
4. Choose **Search** to apply the complete filter selection. Editing a filter alone does not change the displayed report. The report's displayed date range identifies the applied range.
5. **Refresh progress** reloads the applied filters. The report also refreshes every 30 seconds while the tab is visible and when browser focus returns. Unsynchronized offline work becomes visible after it reaches the server.
6. **Reset** restores today's range and all customers, employees, routes, frequencies and outcomes.

Route and plan choices come from assignments in the applied date range, including historical/inactive records. Apply a changed date range before selecting a plan from that range. Changing dates clears the draft route/plan selections; changing salesperson or route clears the draft plan selection. A one-day plan without a reusable route is labelled **One-day assignment** and remains visible under All routes.

## Summary rules

All summary metrics, Journey Plan breakdowns, table rows and exports use the same server-filtered visits. Pagination only changes the displayed rows, not the summary or export.

- Total Visits: number of matching customer visit records.
- Visited, Pending, Missed and Zero Sales: counts of matching records with those outcomes.
- Completed: Visited + Zero Sales. Pending and Missed are excluded.
- Visit Completion: rounded `100 * completed / total`; an empty report shows 0%.
- Total Sales: sum of saved order quantities multiplied by their unit prices, in integer paise before currency formatting. Multiple orders do not multiply visit counts or double-count sales.

For example, 5 Visited, 2 Pending, 1 Missed and 2 Zero Sales produce 10 visits and **70% completion**. Saved orders totalling 850,000 paise display **INR 8,500**. These values are covered with synthetic tests, not hardcoded UI data.

Eligible unplanned visits are included in the matching record count; use the Unplanned outcome filter to isolate them. Frequency uses the assignment's stored recurrence description. Legacy visits without a snapshot fall back to customer-master frequency. Daily, Weekly and Monthly are supported. The report does not recalculate historical visit dates from a route's latest schedule.

## Table, details and export

- Sort Customer, Route/plan, Employee, Visit date/time, Visit frequency, Outcome, Sales or Last updated. Repeated clicks reverse direction; visit ID breaks ties consistently.
- Pagination offers 10, 25 or 50 visits per page, counts and Previous/Next controls.
- The shared three-dot menu supports keyboard navigation, Escape and focus restoration, using the same component as the other administration listings.
- View Visit shows customer/contact details, route/plan, employee, date, recurrence, schedule, duration, priority, outcome, notes, order lines and last update time.
- View Sales Order shows saved order IDs, descriptions, quantities, unit prices, totals and creation timestamps. A visit with no order has an explicit empty state.
- View Visit Notes preserves line breaks and includes the last update time; empty notes have an explicit message.
- Export progress CSV includes **all matching rows across pages** in the current sort order, including visit dates, customer/route codes, employee, recurrence, outcome, notes, order descriptions, total sales and update time. Spreadsheet formula escaping is retained.

## Architecture and limits

`server/modules/routes.js` validates the query and filters visits in PostgreSQL with parameterized SQL. It returns one filtered dataset and summary; the browser sorts and paginates that dataset. The date-range index supports querying all employees by assignment date, and existing order/stop indexes support order lookups. Historical data is neither deleted nor restricted to active master records. Administrator authorization is enforced on the endpoint.

`src/modules/Tracking.tsx` owns draft/applied filters, refresh lifecycle, summaries, detail modes, sorting and pagination. `src/modules/ActionMenu.tsx` shares the existing menu design and keyboard handling across monitoring and record-maintenance screens.

Pagination is currently client-side, as in the application's other small-data directories. Very large multi-year reports are not benchmarked; server pagination and a streamed export can be added if actual dataset size requires them. This update does not claim a production hosting or load-test result.
