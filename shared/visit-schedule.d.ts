export type VisitFrequency = "daily" | "weekly" | "monthly";
export type VisitSchedule = {
  frequency: VisitFrequency;
  weekdays: number[];
  month_dates: number[];
};
export const visitFrequencies: VisitFrequency[];
export const weekdayNames: string[];
export function normalizeVisitSchedule(
  value: Partial<VisitSchedule>,
  fallback?: VisitSchedule,
): VisitSchedule;
export function isVisitDue(schedule: VisitSchedule, date: string): boolean;
export function scheduleSummary(schedule: VisitSchedule): string;
export function normalizeVisitTimes(times: Record<string, string> | undefined, schedule: VisitSchedule): Record<string,string>;
export function visitTimeKey(schedule: VisitSchedule, date: string): string;
export function buildVisitTimeline<T extends VisitSchedule & {duration: number; visit_times?: Record<string,string>}>(stops:T[], date:string, startTime:string): {visits:(T & {startMinute:number;endMinute:number;time:string})[];errors:string[];finishMinute:number;totalMinutes:number};
export function representativeDates(
  first: string,
  last: string,
): Generator<string>;
