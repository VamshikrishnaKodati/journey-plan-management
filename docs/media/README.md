# Screenshots and walkthrough videos

These are captures of the working v2.0.0 application with an isolated in-memory demo, not mockups. Names, coordinates, routes and notes are synthetic demonstration data. `capture.json` records the browser and capture time.

## Production gallery

Captured from the live Vercel deployment at https://journey-plan-management.vercel.app on 27 November 2026, using the public demo accounts.

| Login                            | Dashboard                            |
| -------------------------------- | ------------------------------------ |
| ![Production login](prod-login.png) | ![Production dashboard](prod-dashboard.png) |

| Customers                            | Routes                            |
| ------------------------------------ | --------------------------------- |
| ![Production customers](prod-customers.png) | ![Production routes](prod-routes.png) |

| Tracking                            | Daily Plans                            |
| ----------------------------------- | -------------------------------------- |
| ![Production tracking](prod-tracking.png) | ![Production daily plans](prod-daily.png) |

| Master data                            | Users                            |
| -------------------------------------- | -------------------------------- |
| ![Production master data](prod-masters.png) | ![Production users](prod-users.png) |

<p>
  <img src="prod-mobile-visits.png" alt="Production mobile visits" width="280" />
  <img src="prod-customer-details.png" alt="Production customer details" width="280" />
</p>

## Videos

| Recording                                           | Contents                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Administrator walkthrough](admin-walkthrough.webm) | Dashboard, Customers, Routes, Daily Plans, Track Progress, Users, Master data and the route wizard |
| [Mobile walkthrough](mobile-walkthrough.webm)       | Assigned customer list, customer details and saving a visited outcome and note                     |

Open/download the raw WebM file if GitHub does not show an inline player. These demonstrate the listed online workflows, not every automated test or offline conflict case.

## Desktop gallery

![Shared record action menu](action-menu.png)

| Dashboard                   | Customers                   |
| --------------------------- | --------------------------- |
| ![Dashboard](dashboard.png) | ![Customers](customers.png) |

| Routes                | Daily Plans                     |
| --------------------- | ------------------------------- |
| ![Routes](routes.png) | ![Daily Plans](daily-plans.png) |

| Route information                     | Schedule                        |
| ------------------------------------- | ------------------------------- |
| ![Route information](route-basic.png) | ![Schedule](route-schedule.png) |

| Review                      | Progress                  |
| --------------------------- | ------------------------- |
| ![Review](route-review.png) | ![Tracking](tracking.png) |

| Users               | Master data                     |
| ------------------- | ------------------------------- |
| ![Users](users.png) | ![Master data](master-data.png) |

## Daily, Weekly and Monthly scheduling

| Frequency-first schedule                         | Separate review summaries                               |
| ------------------------------------------------ | ------------------------------------------------------- |
| ![Day-wise weekly and date-wise monthly controls](scheduling-monthly.png) | ![Daily, Weekly and Monthly review sections](scheduling-review.png) |

[Phone schedule view](scheduling-phone.png) | [Phone monthly view](scheduling-phone-monthly.png)

## Mobile gallery

<p>
  <img src="mobile-visits.png" alt="Customer visits on a phone" width="280" />
  <img src="customer-details.png" alt="Customer information and actions" width="280" />
</p>

[Full mobile overview](mobile-overview.png)

## Recreate the media

```bash
npm ci
npm run build
npx playwright install chromium
npm run capture:demo
```

The script uses an ephemeral loopback port and an isolated in-memory PGlite database, closes browser/server when finished and overwrites its generated demo media. Temporary video files stay in ignored `.review-assets/demo-videos/`. Set `CHROMIUM_EXECUTABLE_PATH` to select a preinstalled Chromium executable if needed.


## Track Progress - Update 3

These images come from the passing isolated Chromium tests using synthetic data.

![Ten visits, INR 8,500 sales and 70 percent completion](progress-summary.png)

[Phone report](progress-phone.png) | [Tablet report](progress-tablet.png)


## Compact route editor

Genuine Chromium screenshots with synthetic test records:

- [Compact customer selection](route-customers-compact.png)
- [Phone checkbox rows](route-customers-phone.png)
- [Seven-column monthly schedule](route-monthly-compact.png)
- [Combined date-wise Journey Plan preview](route-combined-preview.png)

See the [UI checklist and verification](../route-ui-review-2026-11-27.md).
