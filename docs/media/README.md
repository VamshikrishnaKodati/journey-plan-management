# Screenshots and walkthrough videos

These are captures of the working v2.0.0 application with an isolated in-memory demo, not mockups. Names, coordinates, routes and notes are synthetic demonstration data. `capture.json` records the browser and capture time.

## Videos

| Recording                                           | Contents                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Administrator walkthrough](admin-walkthrough.webm) | Dashboard, Customers, Routes, Daily Plans, Track Progress, Users, Master data and the route wizard |
| [Mobile walkthrough](mobile-walkthrough.webm)       | Assigned customer list, customer details and saving a visited outcome and note                     |

Open/download the raw WebM file if GitHub does not show an inline player. These demonstrate the listed online workflows, not every automated test or offline conflict case.

## Desktop gallery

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

The script uses an ephemeral loopback port and an in-memory SQLite database, closes browser/server when finished and overwrites its generated demo media. Temporary video files stay in ignored `.review-assets/demo-videos/`. Set `CHROMIUM_EXECUTABLE_PATH` to select a preinstalled Chromium executable if needed.
