# Record action menus

Update 1 standardizes listing actions behind a three-dot button in the Actions column. The application retains one shared menu and one confirmation design across these modules.

| Listing           | View                                                               | Edit                                                             | Activate / Deactivate                                                    |
| ----------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Routes            | Full configuration and ordered customer schedule                   | Existing four-step wizard                                        | Confirmed; activation validates assignment, dependencies and overlaps    |
| Journey Plans     | Assignment, customers, recorded outcomes, notes and orders         | One-day plans; recorded visits protect assignment/date/customers | Confirmed; explicit pauses survive automatic route generation            |
| Customers         | Complete customer and company/stockist details                     | Existing customer form                                           | Confirmed; existing stops and orders remain intact                       |
| Employees / Users | Name, username, access, employee role and status; no password data | Existing account form                                            | Confirmed; the current administrator cannot deactivate their own account |
| Companies         | Name, type, company context and status                             | Existing master form                                             | Confirmed; dependency checks apply                                       |
| Warehouses        | Same shared master details                                         | Existing master form                                             | Confirmed; dependency checks apply                                       |
| Vehicles          | Same shared master details                                         | Existing master form                                             | Confirmed; dependency checks apply                                       |
| Employee Roles    | Same shared master details                                         | Existing master form                                             | Confirmed; dependency checks apply                                       |
| Stockists         | Same shared master details                                         | Existing master form                                             | Confirmed; dependency checks apply                                       |

Only Activate appears for an inactive record, and only Deactivate appears for an active record. The status dialog supports Cancel, shows an updating state, reports server failures and closes after a successful change and refresh. A success notice remains on the listing.

Existing record forms display their status without allowing a second unconfirmed status-changing path. Newly created records can still choose their initial state. Generated Journey Plans are edited through their parent route rather than diverging from the route template. The existing route Delete workflow remains available inside its menu and retains its separate confirmation and history-preserving archival behavior.

## Access and history

All management actions require the administrator application role on the server. Van Sales users cannot call the status, plan-detail or plan-edit APIs. User deactivation also invalidates that user's sessions. Activating a child requires its relevant parent records to be active. Masters with active dependents cannot be deactivated; the existing dependency rules are shared by editing and status actions.

Deactivation does not delete business records. Route deactivation pauses current/future dated assignments. Explicit plan deactivation records `plans.manually_paused` so a later refresh cannot silently reactivate the plan. Reactivating a generated plan requires an active parent route and salesperson. Recorded manual-plan visits permit renaming, but assignment/date/customer changes are rejected to preserve history.

## Interaction and maintenance

The menu is rendered outside the scrolling table container so it is not clipped. Trigger and item targets are at least 44 × 44 CSS pixels. Menus support arrow navigation, Home, End and Escape; outside clicks dismiss them. Views contain readable detail lists instead of editable inputs.

- `src/modules/RecordActions.tsx`: shared menu, confirmation and read-only details.
- `src/modules/JourneyPlanRecord.tsx`: full plan view and safe one-day-plan editor.
- `server/modules/record-actions.js`: authenticated status changes, plan details and plan edits.
- `tests/record-actions.test.js`: six API regression cases.
- `tests/e2e/actions.spec.js`: five browser workflows, run across desktop, phone and tablet.

The ordinary application build uses Vite's native config loader. This avoids the config-bundling directory traversal that the restricted Windows workspace denied; TypeScript validation, production bundling and PWA generation remain part of the build.

Verification results, the corrected mobile-table defect, actual performance observations and migration evidence are recorded in the [27 November review](action-menu-review-2026-11-27.md).
