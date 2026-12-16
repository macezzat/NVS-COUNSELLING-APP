/**
 * Lesson attendance rules (build step 8), pure: bell times and the time now are passed in. The
 * database (supabase/migrations/20261215201000_lesson_functions.sql) enforces the same rules; change both
 * together. An access-rule test compares `checkKind` with the database.
 */
import type { Target } from "@/lib/setup/types";
import { eventTime, type BellTable, type Schedule } from "@/lib/time/bell";

export const LESSON_STATUSES = ["present", "absent", "late"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export interface LessonTimes {
  start: number;
  end: number;
}

/** Start and end of a period in minutes; null when the schedule has no such period. */
export function lessonTimes(bells: BellTable, schedule: Schedule, period: number): LessonTimes | null {
  const [s, e] = [`P${period}_START`, `P${period}_END`];
  if (!bells[s] || !bells[e]) return null;
  const start = eventTime(bells, s, schedule);
  const end = eventTime(bells, e, schedule);
  return start === null || end === null ? null : { start, end };
}

/**
 * - not_started / open (the first minutes) / overdue (time is up, lesson still running)
 * - on_time / late (saved after the first minutes, before the end)
 * - missed (nothing saved by the end) / filled_later (saved after the end: still counts as missed)
 */
export type LessonState = "not_started" | "open" | "overdue" | "on_time" | "late" | "missed" | "filled_later";

/** `savedAt`: minutes on the day of the lesson; the whole last minute still counts. */
export function lessonState(t: LessonTimes, limitMinutes: number, savedAt: number | null, now: number): LessonState {
  if (savedAt !== null) return savedAt > t.end ? "filled_later" : savedAt <= t.start + limitMinutes ? "on_time" : "late";
  if (now < t.start) return "not_started";
  if (now <= t.start + limitMinutes) return "open";
  return now <= t.end ? "overdue" : "missed";
}

/** Saving or changing a lesson after it has ended needs a reason. */
export const lessonNeedsReason = (t: LessonTimes, now: number) => now > t.end;

/**
 * Minutes late = the moment the teacher tapped Late minus the start of the lesson. `sinceTap` is
 * how long before saving that was, measured on the teacher's own device, so a device with a wrong
 * clock makes no difference. At least 1, at most the length of the lesson.
 */
export function minutesLate(t: LessonTimes, now: number, sinceTap: number): number {
  const since = Number.isFinite(sinceTap) && sinceTap > 0 ? sinceTap : 0;
  return Math.max(1, Math.min(Math.floor(now - since) - t.start, t.end - t.start));
}

export interface Morning {
  /** The class's morning register is complete. */
  complete: boolean;
  /** Morning mark; a student without one in a completed register is present. */
  status: string | null;
  /** Arrival time (minutes) of a late arrival. */
  arrivedAt: number | null;
}

export type CheckKind = "missing" | "register";

/**
 * Whether the lesson and the morning register disagree:
 * - "missing": in school this morning, but not in the lesson;
 * - "register": absent in the morning register, but in the lesson.
 * Nothing is raised before the morning register is complete, for a late arrival who came after the
 * lesson began, or once an earlier check that day found that the student left with permission.
 */
export function checkKind(morning: Morning, lesson: LessonStatus, lessonStart: number, leftEarlier: boolean): CheckKind | null {
  const status = morning.status ?? "present";
  if (!morning.complete || leftEarlier || status === "left_early") return null;
  const away = status === "absent" || status === "excused";
  if (lesson !== "absent") return away ? "register" : null;
  if (away || (status === "late" && morning.arrivedAt !== null && morning.arrivedAt > lessonStart)) return null;
  return "missing";
}

/** The mark a lesson starts with before the teacher changes anything. */
export const defaultMark = (morning: Pick<Morning, "status">, leftEarlier: boolean): LessonStatus =>
  leftEarlier || morning.status === "absent" || morning.status === "excused" ? "absent" : "present";

/** Results the supervisor or counsellor can record, per kind of check. */
export const CHECK_RESULTS: Record<CheckKind, readonly string[]> = {
  missing: ["in_class", "clinic", "counsellor", "activity", "left", "skipped", "not_found"],
  register: ["lesson_wrong"],
};

/** Limits from the year setup (sheet Targets and Rules); null when the year has no such target. */
export function lessonLimits(targets: Pick<Target, "code" | "valueNumber">[]) {
  return { record: targetNumber(targets, "LESSON_ATT_MIN"), check: targetNumber(targets, "LESSON_CHECK_MIN") };
}

export const targetNumber = (targets: Pick<Target, "code" | "valueNumber">[], code: string) => targets.find((t) => t.code === code)?.valueNumber ?? null;

export interface LessonMark {
  student: string;
  status: string;
  /** Seconds between the tap on Late and saving; empty without one. */
  sinceTap: string;
  reason: string;
  /** What the screen showed: "" in a lesson that was not saved yet. */
  oldStatus: string;
  oldReason: string;
}

/**
 * What a saved form sends to the database: in a new register every mark, in a saved
 * one only what the teacher changed, so a form left open does not undo a colleague's marks.
 */
export function changedLessonMarks(marks: LessonMark[], t: LessonTimes, now: number) {
  return marks
    .filter((m) => (LESSON_STATUSES as readonly string[]).includes(m.status))
    .filter((m) => !m.oldStatus || m.status !== m.oldStatus || (m.status === "late" && m.reason !== m.oldReason))
    .map((m) => ({
      student: m.student,
      status: m.status,
      // Only a new Late gets a time; a changed reason keeps the minutes already recorded.
      minutes: m.status === "late" && m.oldStatus !== "late" ? minutesLate(t, now, Number(m.sinceTap || 0) / 60) : null,
      reason: m.status === "late" ? m.reason : "",
    }));
}

/** "7A|3|BIO-1" in links and forms: class, period, group. */
export const lessonQuery = (l: { class_code: string; period: number; group_code: string }) =>
  new URLSearchParams({ class: l.class_code, period: String(l.period), ...(l.group_code ? { group: l.group_code } : {}) }).toString();
