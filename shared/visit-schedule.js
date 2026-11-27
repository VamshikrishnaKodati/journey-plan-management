export const visitFrequencies = ["daily", "weekly", "monthly"];
export const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function normalizeVisitSchedule(value, fallback) {
  const input = value.frequency == null ? fallback || value : value;
  if (!visitFrequencies.includes(input.frequency))
    throw new Error("Choose Daily, Weekly or Monthly visit frequency");
  function selection(key, min, max, label) {
    const values = input[key];
    if (
      !Array.isArray(values) ||
      !values.length ||
      values.some((day) => !Number.isInteger(day) || day < min || day > max) ||
      new Set(values).size !== values.length
    )
      throw new Error(`Choose one or more distinct ${label}`);
    return [...values].sort((a, b) => a - b);
  }
  return {
    frequency: input.frequency,
    weekdays:
      input.frequency === "weekly"
        ? selection("weekdays", 0, 6, "weekdays")
        : input.frequency === "daily"
          ? [0, 1, 2, 3, 4, 5, 6]
          : [],
    month_dates:
      input.frequency === "monthly"
        ? selection("month_dates", 1, 31, "dates from 1 to 31")
        : [],
  };
}

export function isVisitDue(schedule, date) {
  if (schedule.frequency === "daily") return true;
  if (schedule.frequency === "monthly")
    return schedule.month_dates.includes(Number(date.slice(8, 10)));
  return schedule.weekdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay());
}

export function scheduleSummary(schedule) {
  if (schedule.frequency === "daily") return "Daily - every day";
  if (schedule.frequency === "monthly")
    return `Monthly - dates ${schedule.month_dates.join(", ")}; unavailable dates are skipped`;
  return `Weekly - ${[1, 2, 3, 4, 5, 6, 0]
    .filter((day) => schedule.weekdays.includes(day))
    .map((day) => weekdayNames[day])
    .join(", ")}`;
}

export function normalizeVisitTimes(times = {}, schedule) {
  if (!times || typeof times !== "object" || Array.isArray(times))
    throw new Error("Provide valid visit timing overrides");
  const allowed =
    schedule.frequency === "daily"
      ? ["daily"]
      : (schedule.frequency === "weekly"
          ? schedule.weekdays
          : schedule.month_dates
        ).map(String);
  for (const [key, time] of Object.entries(times)) {
    if (
      !allowed.includes(key) ||
      typeof time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
    )
      throw new Error("Choose a valid visit time for an assigned day or date");
  }
  return { ...times };
}

export function visitTimeKey(schedule, date) {
  return schedule.frequency === "daily"
    ? "daily"
    : schedule.frequency === "weekly"
      ? String(new Date(`${date}T12:00:00Z`).getUTCDay())
      : String(Number(date.slice(8, 10)));
}

// One timeline drives the editor preview, validation and generated assignments.
export function buildVisitTimeline(stops, date, startTime) {
  let cursor = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3));
  const errors = [];
  const visits = [];
  let totalMinutes = 0;
  for (const stop of stops.filter((stop) => isVisitDue(stop, date))) {
    const explicit = stop.visit_times?.[visitTimeKey(stop, date)];
    const startMinute = explicit
      ? Number(explicit.slice(0, 2)) * 60 + Number(explicit.slice(3))
      : cursor;
    const duration = Number(stop.duration) || 0;
    const endMinute = startMinute + duration;
    if (startMinute < cursor)
      errors.push(
        `Visit timing overlaps an earlier visit or starts before the route on ${date}`,
      );
    if (endMinute > 1440)
      errors.push(`The visit schedule must finish before midnight on ${date}`);
    visits.push({
      ...stop,
      startMinute,
      endMinute,
      time: `${String(Math.floor(startMinute / 60)).padStart(2, "0")}:${String(startMinute % 60).padStart(2, "0")}`,
    });
    cursor = Math.max(cursor, endMinute);
    totalMinutes += duration;
  }
  return { visits, errors, finishMinute: cursor, totalMinutes };
}

// These recurrence rules depend only on weekday and date-of-month: at most 217 patterns.
export function* representativeDates(first, last) {
  const end = new Date(`${last}T12:00:00Z`).getTime();
  const seen = new Set();
  for (
    const date = new Date(`${first}T12:00:00Z`);
    date.getTime() <= end && seen.size < 217;
    date.setUTCDate(date.getUTCDate() + 1)
  ) {
    const key = `${date.getUTCDay()}/${date.getUTCDate()}`;
    if (!seen.has(key)) {
      seen.add(key);
      yield date.toISOString().slice(0, 10);
    }
  }
}
