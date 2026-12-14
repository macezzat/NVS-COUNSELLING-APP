import type { CalendarEntry } from "./types";

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Every date from `from` to `to` inclusive ("YYYY-MM-DD"). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = toDay(from); d <= toDay(to); d += DAY_MS) out.push(toIso(d));
  return out;
}

/** 0 = Sunday ... 6 = Saturday, for a "YYYY-MM-DD" date. */
export function weekdayOf(iso: string): number {
  return new Date(toDay(iso)).getUTCDay();
}

/** True when the day is a school day: not a weekend day and not inside a no-school calendar entry. */
export function isSchoolDay(iso: string, weekendDays: readonly number[], calendar: readonly CalendarEntry[]): boolean {
  if (weekendDays.includes(weekdayOf(iso))) return false;
  return !calendar.some((e) => e.noSchool && e.from <= iso && iso <= e.to);
}

/** Number of school days from the first to the last day for students (overlapping holidays counted once). */
export function countSchoolDays(
  firstDay: string,
  lastDay: string,
  weekendDays: readonly number[],
  calendar: readonly CalendarEntry[],
): number {
  return datesBetween(firstDay, lastDay).filter((d) => isSchoolDay(d, weekendDays, calendar)).length;
}
