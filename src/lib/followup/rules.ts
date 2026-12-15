/**
 * Attendance follow-up and parent call rules (build step 7, matrix tasks 23 and 24), pure.
 * Limits come from the setup workbook (Targets and Rules), never from here. The database
 * (app.cases_due and app.called_at, 20261215170000_parent_contact_follow_up.sql) applies the same
 * rules when it opens the cases; these drive what the screens show.
 */
import type { Confirmation } from "@/lib/control/engine";
import type { BuildingProgress } from "@/lib/attendance/rules";
import { parseNumberList } from "@/lib/setup/targets";

export const CASE_KINDS = ["absence", "excused", "late", "long"] as const;
export type CaseKind = (typeof CASE_KINDS)[number];
export const CASE_ACTIONS = ["summoned", "verbal_warning", "written_warning", "discipline_committee", "note"] as const;

export const CONTACT_DIRECTIONS = ["outgoing", "incoming"] as const;
export const CONTACT_CHANNELS = ["phone", "whatsapp", "meeting", "email", "other"] as const;
export const CONTACT_REASONS = ["absence", "lateness", "behaviour", "academic", "health", "late_pickup", "complaint", "other"] as const;
export const CONTACT_OUTCOMES = ["reached", "no_answer", "not_working"] as const;

export interface Limits {
  /** Days without excuse in the school year, e.g. 3, 5, 7. */
  absence: number[];
  /** Days with excuse in the school year, e.g. 4, 7, 11. */
  excused: number[];
  /** Long absence without excuse (Ministry rule), e.g. 10. */
  long: number[];
  /** A case at every this many late arrivals in the term. */
  late: number | null;
  /** Late arrivals in the term that count as one day without excuse. */
  lateDay: number | null;
}

export function limitsFrom(targets: { code: string; valueText: string }[]): Limits {
  const list = (code: string) => (parseNumberList(targets.find((t) => t.code === code)?.valueText ?? "") ?? []).filter((n) => Number.isInteger(n) && n > 0);
  return {
    absence: list("ABS_MILESTONES"),
    excused: list("ABS_EXCUSED"),
    long: list("ABS_LONG"),
    late: list("LATE_REPEAT")[0] ?? null,
    lateDay: list("LATE_DAY")[0] ?? null,
  };
}

/** A student's mark other than Present, from a completed register. */
export interface Mark {
  date: string;
  status: string;
}

export interface DueCase {
  kind: CaseKind;
  reached: number;
  /** 1 or 2 for lateness (counted per term), 0 for the whole year. */
  term: 0 | 1 | 2;
  reachedOn: string;
}

const sorted = (marks: Mark[]) => [...marks].sort((a, b) => a.date.localeCompare(b.date));
export const termOf = (date: string, t2Start: string | null): 1 | 2 => (t2Start && date >= t2Start ? 2 : 1);

/** Each late arrival with its number in its term. */
function lates(marks: Mark[], t2Start: string | null) {
  const n = { 1: 0, 2: 0 };
  return sorted(marks).filter((m) => m.status === "late").map((m) => {
    const term = termOf(m.date, t2Start);
    return { date: m.date, term, n: ++n[term] };
  });
}

export interface FollowUpCounts {
  absent: number;
  excused: number;
  late: number;
  /** Days added by lateness: one for every `lateDay` late arrivals of a term. */
  lateDays: number;
  /** Absent plus the days added by lateness: what leads to 3, 5 and 7. */
  unexcused: number;
}

export function followUpCounts(marks: Mark[], limits: Limits, t2Start: string | null): FollowUpCounts {
  const absent = marks.filter((m) => m.status === "absent").length;
  const all = lates(marks, t2Start);
  const lateDays = limits.lateDay ? all.filter((l) => l.n % limits.lateDay! === 0).length : 0;
  return { absent, excused: marks.filter((m) => m.status === "excused").length, late: all.length, lateDays, unexcused: absent + lateDays };
}

/** Every case these marks call for. */
export function casesDue(marks: Mark[], limits: Limits, t2Start: string | null): DueCase[] {
  const late = lates(marks, t2Start);
  const dates = (status: string) => sorted(marks).filter((m) => m.status === status).map((m) => m.date);
  const unexcused = [...dates("absent"), ...late.filter((l) => limits.lateDay && l.n % limits.lateDay === 0).map((l) => l.date)].sort();
  const at = (kind: CaseKind, days: string[], at: number[]): DueCase[] =>
    at.filter((n) => days.length >= n).map((n) => ({ kind, reached: n, term: 0, reachedOn: days[n - 1] }));
  return [
    ...at("absence", unexcused, limits.absence),
    ...at("excused", dates("excused"), limits.excused),
    ...at("long", dates("absent"), limits.long),
    ...late.filter((l) => limits.late && l.n % limits.late === 0).map((l): DueCase => ({ kind: "late", reached: l.n, term: l.term, reachedOn: l.date })),
  ];
}

/** The days a case was counted from: "late" in an absence case is a day added by lateness. */
export function countedDays(c: { kind: string; reached: number; term: number }, marks: Mark[], limits: Limits, t2Start: string | null): Mark[] {
  const late = lates(marks, t2Start);
  if (c.kind === "late") return late.filter((l) => l.term === c.term).slice(0, c.reached).map((l) => ({ date: l.date, status: "late" }));
  const wanted = c.kind === "excused" ? "excused" : "absent";
  const days = marks.filter((m) => m.status === wanted);
  const added = c.kind === "absence" ? late.filter((l) => limits.lateDay && l.n % limits.lateDay === 0).map((l) => ({ date: l.date, status: "late" })) : [];
  return sorted([...days, ...added]).slice(0, c.reached);
}

/** The Principal is told at the last absence limit (7) and at the long absence limit (10). */
export const reachesPrincipal = (c: { kind: string; reached: number }, limits: Limits) =>
  c.kind === "long" || (c.kind === "absence" && limits.absence.length > 0 && c.reached === Math.max(...limits.absence));

// ---------------------------------------------------------------------------
// Calls to the parents of absent students (task 23)
// ---------------------------------------------------------------------------
export interface Attempt {
  guardianId: string | null;
  outcome: string;
  reason: string;
}

/**
 * "known": a parent was reached and gave the reason; "tried": every guardian was tried without an
 * answer (counts as called, reason still unknown); "open": still to call.
 */
export type CallState = "known" | "tried" | "open";

export function callState(guardianIds: string[], attempts: Attempt[]): CallState {
  const calls = attempts.filter((a) => a.reason === "absence");
  if (calls.some((a) => a.outcome === "reached")) return "known";
  return guardianIds.length > 0 && guardianIds.every((g) => calls.some((a) => a.guardianId === g)) ? "tried" : "open";
}

/** Days absent in a row up to `date`, over school days (marks of other days break the row). */
export function daysInARow(marks: Mark[], date: string, isSchoolDay: (date: string) => boolean, firstDay: string): number {
  const away = new Set(marks.filter((m) => m.status === "absent" || m.status === "excused").map((m) => m.date));
  let n = 0;
  for (const d = new Date(`${date}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() - 1)) {
    const day = d.toISOString().slice(0, 10);
    if (day < firstDay) return n;
    if (!isSchoolDay(day)) continue;
    if (!away.has(day)) return n;
    n++;
  }
}

export interface CallProgress {
  building_code: string;
  absent: number;
  called: number;
  last_at: string | null;
}

/**
 * Task 23 is done when every register of the building is complete and every absent student counts
 * as called; its time is the last register or the last call, whichever is later.
 */
export function callConfirmation(p: BuildingProgress | undefined, c: CallProgress | undefined, minutes: (iso: string) => number | null): Confirmation[] {
  if (!p || !c || p.classes === 0 || p.completed !== p.classes || c.called < c.absent || !p.last_completed_at) return [];
  const times = [p.last_completed_at, ...(c.last_at ? [c.last_at] : [])].map(minutes);
  return times.some((t) => t === null) ? [] : [{ taskNo: 23, slot: "", atMinutes: Math.max(...(times as number[])) }];
}

/** The database file (app.close_case) asks the same before a case can be closed. */
export function missingContacts(c: { kind: string; supervisor_contact_at: string | null; counsellor_contact_at: string | null }): ("parent" | "supervisor" | "counsellor")[] {
  if (c.kind === "late") return c.supervisor_contact_at || c.counsellor_contact_at ? [] : ["parent"];
  return [...(c.supervisor_contact_at ? [] : (["supervisor"] as const)), ...(c.counsellor_contact_at ? [] : (["counsellor"] as const))];
}
