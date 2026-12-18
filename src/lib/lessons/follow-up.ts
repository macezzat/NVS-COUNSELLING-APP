/**
 * Lessons not recorded, warnings, absence per subject and lateness marks (build step 8, part B), pure.
 * The database (supabase/migrations/20261216081000_lesson_follow_up_functions.sql) applies the same rules
 * and is the one that issues warnings; change both together. Access-rule tests compare them.
 */
import { parseNumberList } from "@/lib/setup/targets";
import type { Target } from "@/lib/setup/types";

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** First day of the school week of a date: the first day after the weekend. A weekend day belongs to the week before it. */
export function weekStart(date: string, weekendDays: number[]): string {
  for (let i = 0; i < 7; i++) {
    const d = addDays(date, -i);
    if (!weekendDays.includes(weekdayOf(d)) && weekendDays.includes(weekdayOf(addDays(d, -1)))) return d;
  }
  return addDays(date, -weekdayOf(date)); // no weekend in the year setup: from Sunday
}

/** The last day (calendar) of the week that starts on `start`. */
export const weekEnd = (start: string) => addDays(start, 6);
export const shiftWeek = (start: string, weeks: number) => addDays(start, 7 * weeks);

export interface MissedLesson {
  date: string;
  period: number;
  /** The teacher was absent that day. */
  excused: boolean;
}

/** Lessons of one teacher that count towards a warning: two classes taught together in one period are one lesson. */
export const countedLessons = (missed: MissedLesson[]) => new Set(missed.filter((m) => !m.excused).map((m) => `${m.date}|${m.period}`)).size;

export const WARNING_ISSUERS = ["HOD", "VICE_PRINCIPAL", "PRINCIPAL", "HR_HEAD"] as const;
export type WarningIssuer = (typeof WARNING_ISSUERS)[number];

/** The level of a new warning: one more than the earlier ones that still count and were not cancelled, at most 4 (HR). Which still count: counts() in src/lib/hr/rules.ts (ESC_MONTHS). */
export const nextLevel = (earlierNotCancelled: number) => Math.min(4, earlierNotCancelled + 1);

/**
 * Who issues a level. Level 1 of a head of department goes to the vice principal. When nobody holds the
 * post (or it is the teacher's own post), the next level up issues it.
 */
export function issuerOf(level: number, teacher: { isHead: boolean }, available: Partial<Record<WarningIssuer, boolean>>): WarningIssuer {
  for (let i = level - 1; i < 3; i++) {
    const role = WARNING_ISSUERS[i];
    if (role === "HOD" && teacher.isHead) continue;
    if (available[role]) return role;
  }
  return "HR_HEAD";
}

export const OUTCOMES: Record<number, readonly string[]> = { 1: ["reviewed"], 2: ["follow_up"], 3: ["written_warning", "hr_referral"], 4: [] };

export type WarningState = "cancelled" | "waiting_reply" | "waiting_issuer" | "waiting_hr" | "done";

export function warningState(w: { level: number; reply: string | null; outcome: string | null; hr_text: string | null; cancelled_at: string | null }): WarningState {
  if (w.cancelled_at) return "cancelled";
  if (w.level === 4) return w.hr_text ? "done" : "waiting_hr";
  if (w.outcome) return w.outcome === "hr_referral" && !w.hr_text ? "waiting_hr" : "done";
  return w.level < 3 && !w.reply ? "waiting_reply" : "waiting_issuer";
}

// ---------------------------------------------------------------------------
// Absence per subject
// ---------------------------------------------------------------------------

export interface SubjectMark {
  /** Official morning mark of the day; null when the student was present or the register is not complete. */
  morning: string | null;
  /** Mark in the lesson; null when the teacher did not record it. */
  lesson: string | null;
  /** What was found out about a student missing from the lesson. */
  result: string | null;
  /** Found to have left school with permission, in this lesson or an earlier one of the day. */
  left: boolean;
}

/**
 * Whether a lesson counts as an absence in its subject. A day's absence counts for every lesson of the day,
 * recorded or not. The clinic, the counsellor and school activities do not count.
 */
export function subjectAbsence(m: SubjectMark): "unexcused" | "excused" | null {
  if (m.morning === "absent") return "unexcused";
  if (m.morning === "excused") return "excused";
  if (m.lesson !== "absent") return null;
  if (m.morning === "left_early" || m.left) return "excused";
  return ["in_class", "clinic", "counsellor", "activity"].includes(m.result ?? "") ? null : "unexcused";
}

export interface SubjectLimits {
  unexcused: number[];
  excused: number[];
}

/** Limits for a subject by its lessons a week (1-2, or 3 and more); empty when the year has no such targets. */
export function subjectLimits(targets: Pick<Target, "code" | "valueText">[], weekly: number): SubjectLimits {
  const list = (code: string) => parseNumberList(targets.find((t) => t.code === code)?.valueText ?? "") ?? [];
  return weekly >= 3 ? { unexcused: list("SUBJ_ABS_HIGH"), excused: list("SUBJ_EXC_HIGH") } : { unexcused: list("SUBJ_ABS_LOW"), excused: list("SUBJ_EXC_LOW") };
}

/** The highest limit reached (1 = first), 0 when none. */
export const reachedLimit = (count: number, limits: number[]) => limits.filter((l) => count >= l).length;

// ---------------------------------------------------------------------------
// Lateness marks
// ---------------------------------------------------------------------------

/** Which latenesses cost a mark: every unexcused one from number `from` in the same subject and term. */
export const deductedLates = (unexcused: number, from: number) => Array.from({ length: Math.max(0, unexcused - from + 1) }, (_, i) => from + i);

export interface Decision {
  head_ok: boolean | null;
  senior_ok: boolean | null;
}

/** A deduction counts only after both the head of department and the vice principal approve it. */
export const deductionState = (d: Decision): "approved" | "rejected" | "waiting" =>
  d.head_ok === false || d.senior_ok === false ? "rejected" : d.head_ok && d.senior_ok ? "approved" : "waiting";

export const totalMarks = (rows: (Decision & { marks: number })[]) => rows.filter((r) => deductionState(r) === "approved").reduce((sum, r) => sum + r.marks, 0);
