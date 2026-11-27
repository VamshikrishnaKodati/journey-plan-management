# Requirements and implementation decisions

Source documents: `System Test Task Assignment-1.pdf` (four pages), and `System Task_Ref (2).docx` (user story plus three reference screenshots).

The PDF describes a system-testing assignment. Its submission instructions were treated as source requirements, not independent authorization. The user subsequently authorized implementation, then explicitly expanded the scope to all application features shown in the Word reference and eight screenshots. The SSGA instructions were corrected by the user and do not apply. The complete expanded scope and implementation decisions are in [modules.md](modules.md).

## Traceability

| Requirement                                                 | Implementation                                                                                  | Verification                                                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| FR-1: multiple customers, date, assignee, save and activate | Administrator form; transactional plan creation; draft activation                               | TS-001 browser test; API validation tests                                                                  |
| FR-2: login and today's assigned plan                       | HttpOnly cookie sessions; server business date; assignment-filtered queries                     | TS-002 and authorization/date API tests                                                                    |
| FR-3: mobile customer list                                  | Responsive customer cards, search, status filters, readable field information                   | TS-003, TS-008, TS-010; accessibility scans                                                                |
| FR-4: details and visit actions                             | Details dialog, completion/status, notes, one-item sales orders, persistent visits              | TS-004/005; decimal money/idempotency tests                                                                |
| NFR-1: mobile-first                                         | Phone/tablet layout, stacked forms and one-column cards on phones                               | Browser viewport tests at 320/390/768/1280px                                                               |
| NFR-2: field use, limited connectivity, 44px targets        | High contrast, labelled statuses, full-width save action, offline shell and durable outbox      | Automated geometry/a11y checks, offline/reconnect tests; physical field testing outstanding                |
| NFR-3: plan within 2s on 3G, details within 1s              | Precompressed assets; indexed daily plan lookup; complete detail prefetch; local detail opening | Dedicated Chromium test, 750kbps down / 250kbps up / 400ms latency, warm application shell, five customers |

TS-006 tests both no assignment and an assigned plan with no customers. TS-007 verifies that tomorrow's customers remain hidden. TS-009 requires physical one-handed assessment and remains manual. No automated result substitutes for physical outdoor testing.

## Forward-engineered decisions

These decisions fill gaps in the supplied requirements and remain subject to business review.

1. **Business date:** Asia/Kolkata by default, configurable per deployment. Store a plan's date as a calendar date, not a browser timestamp. API authorization uses the server date.
2. **Route validity versus assignment date:** reusable routes now carry validity dates, company/warehouse/vehicle dependencies, employee assignment and Daily/Weekly/Monthly per-customer schedules. Dated Journey Plans snapshot those routes for the working day. Current and historical visits are preserved when templates change; future unvisited snapshots can be regenerated. Automatic travel/route optimization was not shown and is not inferred.
3. **Multiple plans:** allow them; preserve plan names and separate visit IDs. A customer can have a distinct visit in each plan. Duplicate customers inside one plan are rejected.
4. **Empty plans:** allow active empty plans to support the specified empty-state scenario. Display a different message for an empty assigned plan versus no assigned plan.
5. **Visit/customer status:** pending, visited, missed, and zero sales describe the visit; Unplanned is a separate flag. Administrators maintain customer activation independently. Salespeople can add eligible company-scoped unplanned visits online and record downloaded visits offline.
6. **Sales orders:** no catalogue, tax, stock, discounts, or pricing rules were supplied. Provide an explicit item description, integer quantity, and INR unit price with up to two decimals. This records an order; it does not perform inventory allocation, invoicing, taxation, or payment.
7. **Offline:** require an initial online login/download. Persist pending writes before showing saved feedback; retry on reconnect/open/manual sync. Do not depend solely on browser background sync.
8. **Duplicate submissions:** persist operation IDs and their results transactionally with each visit/order. Reusing an ID for a different payload returns a conflict.
9. **Concurrent edits:** reject stale versions, retain the local operation and notes, and expose an export for support reconciliation. Keep the original version for an open editor. A rejected visit blocks its dependent edits, while independent visits can sync and fresh assignments continue downloading. Pending edits are merged into refreshed data without overwriting unaffected server changes. Past-day work requires review rather than silent timestamp reassignment.
10. **Performance boundaries:** report login-to-visible-plan timing with the shell loaded, plus local details opening. First installation/cold download, very large plan sets, physical 3G radios, packet loss and low-end CPU conditions need separate measurements. No universal 3G performance claim follows from one emulated profile.

## Design application

Unslop audit: this workspace contained no pre-existing UI code. The supplied references have tiny metadata, clipped mobile tabs, and dense desktop forms; their exact rendered contrast and touch geometry cannot be established from raster images.

- Product: daily customer visits for van salespeople and their route administrators.
- Character: practical, calm, legible.
- World: route lists, store visits, and field notebooks.
- Moments: visit-progress indicator and clearly readable customer cards.
- Signature: route-stop numbering paired with the visit's plan name.

Use a four-pixel spacing scale, neutral surfaces, one dark green accent, system fonts, semantic status text, aligned data, visible focus and reduced-motion support. Mobile actions have 44px minimum targets; checkbox labels provide the clickable target. No decorative animation, generated imagery, or downloaded fonts are needed.


## Update 3 - Track Progress

The monitoring report adds inclusive From/To dates; customer name/code search; Route, Salesperson, Journey Plan, Daily/Weekly/Monthly frequency and outcome filters; Search/Reset/Refresh; matching sales/completion summaries; sorting, pagination and full filtered export. Completion is Visited + Zero Sales; Pending/Missed are excluded. Read-only three-dot actions show visit details, notes, saved orders and timestamps. See [business rules](track-progress.md) and the [actual verification report](track-progress-review-2026-11-27.md).


## Route creation UI review

The four-step wizard incorporates UI-01 through UI-20 from the supplied UI review: compact frequency/customer selection, direct moves and bulk filters, three-dot timing actions and reordering, per-weekday/date tables and clocks, seven-column dates, deferred validation, sticky navigation and a combined non-overlapping date preview. See the [acceptance checklist and actual execution report](route-ui-review-2026-11-27.md).
