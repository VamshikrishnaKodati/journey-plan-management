# Chromium assignment review — 26 November 2026

Reviewed the original four-page `System Test Task Assignment-1.pdf` and the story and reference screens in `System Task_Ref (2).docx`. Executed their scenarios against the current application, including the expanded administration modules. The documents define the review criteria; their submission text was not treated as an instruction to publish or send results.

## Results

| Check | Result |
| --- | --- |
| TypeScript and production/PWA build | Passed |
| API checks | 28 passed; 0 failed |
| Chromium browser checks | 64 passed; 0 failed; 2 deliberately skipped |
| Unexpected / flaky checks | 0 / 0 |
| Browser suite duration | 272.4 seconds |
| Browser / automation | Chromium 158.0.8127.18; Playwright 1.65.1 |
| Live administrator login | Passed with the user-supplied `admin_test` credentials |
| Live module review | All seven modules opened; screenshots captured |
| Live runtime / automated accessibility errors | 0 page errors; 0 WCAG A/AA violations detected across the seven modules |
| Live recovery and reload | Updated shell loaded; authenticated dashboard survived reload |

The browser matrix uses desktop, Pixel 7 and iPad Mini dimensions in Chromium. The tablet profile does not imply testing Safari or a physical iPad. The two skips are duplicate performance cases on phone/tablet; the network-shaped performance check executes on desktop. The installed Chromium build was used explicitly because downloading Playwright's newer build stalled. These results apply to the recorded browser version.

Destructive, create/edit and visit-action scenarios ran on the dedicated `data/e2e.sqlite` database at port 4173 with independent fixture accounts. The live review at `localhost:3001` used the supplied administrator password only through an environment variable. It navigated and inspected records without creating, changing or deleting business records. The password is not stored in the review script or this report.

## Assignment traceability

| Scenario | Execution / outcome |
| --- | --- |
| TS-001 | Created, assigned and activated today's plan with five customers; passed in all three layouts |
| TS-002 | Salesperson signed in and viewed today's assigned visits; passed |
| TS-003 | Customer cards and essential information displayed on mobile; passed |
| TS-004 | Opened customer details with address, code, phone and route context; passed |
| TS-005 | Saved visit outcome, notes and order; verified persistence after reload; passed |
| TS-006 | Verified separate states for no assignment and an empty assigned plan; passed |
| TS-007 | Verified a future plan does not appear today; passed |
| TS-008 | Verified phone/tablet layouts and no document overflow at 320, 390, 768 and 1280 CSS pixels; passed |
| TS-009 | Physical one-handed operation: pending human testing on a real device; emulation cannot establish reach, grip or touch accuracy |
| TS-010 | Verified visible button bounds meet the 44 × 44 CSS-pixel minimum; passed |

Nine assignment scenarios have automated evidence. TS-009 remains manual and is not counted as an automated pass or as one of the two skipped duplicate timing checks.

Additional passing workflows cover the four-step route wizard, assignment and schedule, customer maintenance, CSV preview/import/export, users and master records, map markers, unplanned visits, progress tracking, authorization, expired sessions, offline persistence/reconnection, duplicate-order prevention, concurrent-edit conflicts and old-cache recovery with another old tab open.

## Performance

| Observation | Measured | Assignment limit |
| --- | --- | --- |
| Login submission to visible five-customer plan | 1,537 ms | 2,000 ms |
| Customer selection to visible details | 105 ms | 1,000 ms |

Profile: 750 kbps download, 250 kbps upload, 400 ms latency, warm application shell, local backend, five customers and no CPU throttle. These are individual observations under emulation, not a cold-download or physical-radio benchmark.

## Findings and usability review

No application failures were observed in the executed checks. No application code changes were required for this review. The review harness initially used a convenience browser page incompatible with the accessibility scanner; it was corrected to use an explicit browser context and then passed. This was a tooling issue, not a product defect.

One lower-priority usability recommendation remains: the phone overview places the route selector, progress, counters and filtering controls above the customer cards. In the captured 390 × 844 layout, users must scroll before reaching the first customer. Consider a more compact mobile overview while retaining the touch target sizes. This is review feedback, not a failed functional assertion. The status strip scrolls horizontally by design; verify discoverability during TS-009.

Labels, readable status text, touch controls, keyboard focus and offline/conflict feedback passed the automated checks. Real one-handed reach, sunlight/glare, touch accuracy, screen-reader operation and extended field connectivity still require human evaluation. Map checks use synthetic coordinates and do not certify the external tile service.

## Evidence

- [Committed browser result summary](evidence/chromium-summary.json)
- [Public screenshot and video gallery](media/README.md), captured separately with synthetic demo data
- [Dashboard](media/dashboard.png)
- [Customer directory](media/customers.png)
- [Route scheduling](media/route-schedule.png)
- [Customer details](media/customer-details.png)

The detailed Playwright HTML/JSON reports, screenshots and traces are generated locally under `playwright-report/`, `test-results/` and `.review-assets/`. They are excluded from Git. Run the commands below to recreate the full test evidence. The public gallery demonstrates the working UI but is not a replacement for the browser test report.

## Reproduce

```powershell
npm.cmd run build
npm.cmd test
# Use the recorded installed Chromium build on this workstation:
$env:CHROMIUM_EXECUTABLE_PATH = "$env:LOCALAPPDATA\ms-playwright\chromium-1254\chrome-win64\chrome.exe"
npm.cmd run test:chromium
```

On a new workstation, install the matching browser with `npx.cmd playwright install chromium` and omit the executable override. The optional live reviewer is `node scripts/review-live-chromium.js`; supply `JOURNEY_REVIEW_PASSWORD` through your environment and remove it after execution. It checks the existing account and leaves business records unchanged.
