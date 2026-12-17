/**
 * Meetings and calendars (step 8D), pure. The database applies the same rules when something is saved
 * (supabase/migrations/20261216181000_meeting_functions.sql): change both together.
 * Times are milliseconds (`at()` turns a Bahrain date and clock time into them).
 */
import { isSchoolDay } from "@/lib/setup/school-days";
import type { YearSetup } from "@/lib/setup/types";

export const LENGTHS = [15, 30, 45, 60, 90, 120] as const;
const MIN = 60_000;

/** A Bahrain date and clock time ("2026-12-16", "09:30") as a moment. */
export const at = (date: string, clock: string): number => Date.parse(`${date}T${clock}:00+03:00`);

/** The Bahrain date and clock time of a moment. */
export function local(ms: number): { date: string; time: string } {
  const iso = new Date(ms + 180 * MIN).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export const nextDate = (date: string, days = 1): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

type Days = Pick<YearSetup, "year" | "calendar">;
export const schoolDay = (date: string, s: Days): boolean =>
  date >= s.year.firstDay && date <= s.year.lastDay && isSchoolDay(date, s.year.weekendDays, s.calendar);

/**
 * Until when people answer: `days` school days later at the same time, or `minutes` before the meeting when
 * that is sooner. A meeting called later than that: until it starts. Without the targets: no deadline.
 */
export function replyDue(sent: number, start: number, setup: Days, limit: { days: number | null; minutes: number | null }): number | null {
  if (!limit.days || !limit.minutes) return null;
  const last = start - limit.minutes * MIN;
  if (last <= sent) return start;
  const { date, time } = local(sent);
  const rest = sent - at(date, time);
  let [d, left] = [date, limit.days];
  while (left > 0 && at(d, time) + rest < last) {
    d = nextDate(d);
    if (schoolDay(d, setup)) left--;
  }
  return Math.min(last, at(d, time) + rest);
}

export interface Span {
  start: number;
  end: number;
}

/** One meeting may start when another ends. */
export const overlaps = (a: Span, b: Span): boolean => a.start < b.end && a.end > b.start;

export interface Busy extends Span {
  staffId: string;
  /** "On duty": a meeting is possible, with a warning. */
  soft: boolean;
}

export type Availability = "free" | "duty" | "busy";

export function availability(staffId: string, span: Span, busy: Busy[]): Availability {
  const hits = busy.filter((b) => b.staffId === staffId && overlaps(b, span));
  return hits.some((b) => !b.soft) ? "busy" : hits.length ? "duty" : "free";
}

export interface FreeTime extends Span {
  /** People who are on duty then; nobody is busy. */
  onDuty: string[];
}

/**
 * The first times when none of the people is busy, every quarter of an hour inside the school day. Times
 * when everyone is free come first; times when somebody is on duty fill the list. A few from each day.
 */
export function freeTimes(
  people: string[],
  busy: Busy[],
  days: string[],
  window: { from: number; to: number },
  minutes: number,
  now: number,
  { count = 6, perDay = 2 } = {},
): FreeTime[] {
  const free: FreeTime[] = [];
  const duty: FreeTime[] = [];
  const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  for (const day of days) {
    const found: Record<"free" | "duty", FreeTime[]> = { free: [], duty: [] };
    for (let m = Math.ceil(window.from / 15) * 15; m + minutes <= window.to; m += 15) {
      const span = { start: at(day, clock(m)), end: at(day, clock(m)) + minutes * MIN };
      if (span.start <= now) continue;
      const states = people.map((p) => ({ p, s: availability(p, span, busy) }));
      if (states.some((x) => x.s === "busy")) continue;
      const onDuty = states.filter((x) => x.s === "duty").map((x) => x.p);
      const list = found[onDuty.length ? "duty" : "free"];
      if (list.length < perDay && !list.some((x) => overlaps(x, span))) list.push({ ...span, onDuty });
    }
    free.push(...found.free);
    duty.push(...found.duty);
    if (free.length >= count) break;
  }
  const chosen = free.slice(0, count);
  for (const d of duty) if (chosen.length < count && !chosen.some((x) => overlaps(x, d))) chosen.push(d);
  return chosen.sort((a, b) => a.start - b.start);
}

export interface Person {
  required: boolean;
  answer: string;
}

/** Every required person has approved. Optional people never hold a meeting back. */
export const allApproved = (people: Person[]): boolean => people.some((p) => p.required) && people.every((p) => !p.required || p.answer === "approved");

/** The notice a person was given before a final time, in whole hours. */
export const noticeHours = (from: string, start: string): number => Math.max(0, Math.floor((Date.parse(start) - Date.parse(from)) / 3_600_000));
