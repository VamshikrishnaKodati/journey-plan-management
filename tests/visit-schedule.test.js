import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeVisitSchedule,
  isVisitDue,
  representativeDates,
} from "../shared/visit-schedule.js";

test("weekly selections support Monday through Sunday and reject empty/duplicate days", () => {
  const weekly = normalizeVisitSchedule({
    frequency: "weekly",
    weekdays: [5, 1, 3],
  });
  assert.deepEqual(weekly.weekdays, [1, 3, 5]);
  assert.equal(isVisitDue(weekly, "2026-11-27"), true);
  assert.equal(isVisitDue(weekly, "2026-11-26"), false);
  assert.equal(
    isVisitDue(
      normalizeVisitSchedule({ frequency: "weekly", weekdays: [0] }),
      "2026-11-29",
    ),
    true,
  );
  for (const weekdays of [[], [1, 1], [7], [-1], [1.5], ["1"]])
    assert.throws(() =>
      normalizeVisitSchedule({ frequency: "weekly", weekdays }),
    );
});
test("monthly occurrences skip nonexistent dates and respect leap years", () => {
  const monthly = normalizeVisitSchedule({
    frequency: "monthly",
    month_dates: [31, 29],
  });
  for (const date of ["2027-02-28", "2027-03-01", "2028-02-28", "2026-11-30"])
    assert.equal(isVisitDue(monthly, date), false, date);
  for (const date of ["2028-02-29", "2027-01-31", "2027-04-29"])
    assert.equal(isVisitDue(monthly, date), true, date);
  for (const month_dates of [[], [0], [32], [1, 1], [1.1], ["1"]])
    assert.throws(() =>
      normalizeVisitSchedule({ frequency: "monthly", month_dates }),
    );
  assert.throws(() => normalizeVisitSchedule({ frequency: "fortnightly" }));
});
test("calendar representatives are bounded and include later monthly/weekday combinations", () => {
  const dates = [...representativeDates("2027-01-01", "9999-12-31")];
  assert.equal(dates.length, 217);
  assert.ok(
    dates.some(
      (date) =>
        date.endsWith("-15") && new Date(`${date}T12:00:00Z`).getUTCDay() === 5,
    ),
  );
  assert.equal(
    [...representativeDates("2027-02-01", "2027-02-28")].some((date) =>
      date.endsWith("-31"),
    ),
    false,
  );
});
