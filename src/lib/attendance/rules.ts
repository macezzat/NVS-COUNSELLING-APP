/**
 * Attendance rules (build step 6), pure: bell times, dates and the time now are passed in.
 * The database functions (supabase/migrations/20261215140000_attendance.sql) enforce the same
 * rules; these drive what the screens show and ask for.
 */
import { eventTime, type BellTable, type Schedule } from "@/lib/time/bell";
import type { Confirmation } from "@/lib/control/engine";

export const STATUSES = ["present", "absent", "excused", "late", "left_early"] as const;
export type Status = (typeof STATUSES)[number];

/** Late arrival reasons approved by the Principal (15 Dec 2026); OTHER needs the reason written. */
export const LATE_REASONS = ["TRAFFIC", "HOME", "APPOINTMENT", "BUS_LATE", "FAMILY", "OTHER"] as const;
export type LateReason = (typeof LATE_REASONS)[number];

export const DOC_TYPES = ["medical", "official", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_MIME: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
export const DOC_MAX_BYTES = 5 * 1024 * 1024;

/**
 * "not_open": before the register opens (end of assembly, 7:30); "open": until the attendance
 * deadline (8:00); "after_deadline": a change needs a reason; "past": an earlier day, corrected
 * by the building's supervisor, the attendance checker or the Head of Office with a reason.
 */
export type RegisterPhase = "future" | "not_open" | "open" | "after_deadline" | "past";

export function registerPhase(date: string, today: string, nowMinutes: number, bells: BellTable, schedule: Schedule): RegisterPhase {
  if (date > today) return "future";
  if (date < today) return "past";
  const open = bells.ASM_END ? eventTime(bells, "ASM_END", schedule) : null;
  const deadline = bells.ATT_DEADLINE ? eventTime(bells, "ATT_DEADLINE", schedule) : null;
  if (open !== null && nowMinutes < open) return "not_open";
  return deadline !== null && nowMinutes > deadline ? "after_deadline" : "open";
}

/** First entries may be taken late without a reason (the task then counts as late); changes may not. */
export const changeNeedsReason = (phase: RegisterPhase, isChange: boolean) => phase === "past" || (phase === "after_deadline" && isChange);

/** A student arriving after the start of assembly (ASM_START) is late. */
export function isLate(arrivedMinutes: number, bells: BellTable, schedule: Schedule): boolean {
  const start = bells.ASM_START ? eventTime(bells, "ASM_START", schedule) : null;
  return start !== null && arrivedMinutes > start;
}

export type Counts = Record<Status, number> & { total: number };

/** Every student of a completed register without an entry is Present. */
export function countStatuses(total: number, entries: { status: string }[]): Counts {
  const c: Counts = { present: 0, absent: 0, excused: 0, late: 0, left_early: 0, total };
  let marked = 0;
  for (const e of entries) {
    if ((STATUSES as readonly string[]).includes(e.status)) {
      c[e.status as Status]++;
      marked++;
    }
  }
  c.present += Math.max(0, total - marked);
  return c;
}

/**
 * Absence rate = absences / student-days (excused absences included and counted separately too);
 * lateness rate = late arrivals / student-days. Null without students.
 */
export function rates(c: Counts): { absence: number | null; late: number | null } {
  return c.total ? { absence: (c.absent + c.excused) / c.total, late: c.late / c.total } : { absence: null, late: null };
}

export interface BuildingProgress {
  building_code: string;
  classes: number;
  completed: number;
  last_completed_at: string | null;
  bus_students: number;
  bus_completed_at: string | null;
  bus_confirmed_at: string | null;
}

/**
 * Task 20 is done when the bus check is completed; task 22 when every class register is.
 * `minutes` gives the time on the day itself, or null for a record completed on a later day
 * (a correction afterwards does not make the task done).
 */
export function attendanceConfirmations(p: BuildingProgress | undefined, minutes: (iso: string) => number | null): Confirmation[] {
  if (!p) return [];
  const out: Confirmation[] = [];
  const add = (taskNo: number, iso: string | null) => {
    const atMinutes = iso ? minutes(iso) : null;
    if (atMinutes !== null) out.push({ taskNo, slot: "", atMinutes });
  };
  add(20, p.bus_completed_at);
  if (p.classes > 0 && p.completed === p.classes) add(22, p.last_completed_at);
  return out;
}

/** The kind of file from its first bytes (never trusted from its name): PDF, JPG or PNG, else null. */
export function sniffDocument(bytes: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}

export interface PostedMark {
  student: string;
  status: string;
  reason: string;
  /** What the screen showed: "" when the student had no mark yet. */
  oldStatus: string;
  oldReason: string;
}

/**
 * Only what the person changed is sent, so a form left open does not overwrite marks made
 * meanwhile. Late and Left early come from their own records and are never sent.
 * `sendUnmarked`: also send Present for students without a mark (the bus check).
 */
export function changedMarks(marks: PostedMark[], sendUnmarked = false): { student: string; status: string; reason: string }[] {
  return marks
    .filter((m) => ["present", "absent", "excused"].includes(m.status))
    .filter((m) => {
      if (!m.oldStatus) return sendUnmarked || m.status !== "present";
      return m.status !== m.oldStatus || (m.status === "excused" && m.reason !== m.oldReason);
    })
    .map(({ student, status, reason }) => ({ student, status, reason: status === "excused" ? reason : "" }));
}

/** Stored in "brought by" when the student came alone (shown in both languages). */
export const ALONE = "ALONE";
