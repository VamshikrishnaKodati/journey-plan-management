import type { VisitStatus } from "./data";

export const statuses: { value: VisitStatus | "all"; label: string }[] = [
  { value: "all", label: "All visits" },
  { value: "pending", label: "Pending" },
  { value: "visited", label: "Visited" },
  { value: "missed", label: "Missed" },
  { value: "zero_sales", label: "Zero sales" },
];
export const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
