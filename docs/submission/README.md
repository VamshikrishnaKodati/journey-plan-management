# Single-PDF test submission

Open **Journey-Plan-Test-Submission.pdf**. It contains the full 32-page report, embedded screenshots, execution metrics, defect register, mobile feedback, performance observations and recommendations. No separate HTML report is needed to read the submission.

The report consolidates recorded evidence from 26-27 November 2026. It does not claim a new functional test run, actual-device testing, or unmeasured network/Lighthouse results. Historical failures and reruns remain visible.

Generation on the original QA workspace:

```powershell
node scripts/render-submission-report.mjs
```

This requires Python, the repository's Playwright dependency, installed Chromium, the committed screenshot/JSON sources and the retained ignored QA logs referenced by the generator. Set `CHROMIUM_EXECUTABLE_PATH` if the installed browser path differs. The HTML is the print source; the JSON manifests are validation/provenance aids. The PDF is the submission artifact.
