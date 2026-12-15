/**
 * Control engine rules per task, from the "Automation and Control" sheet of 06-REF-01 v1.2.
 * Clock times in the matrix are stored as bell event codes plus offsets (minutes), so they follow
 * each building's schedule (A, B or A+B) and the year's bell times. A unit test checks that they
 * give the matrix times with the 2026-27 bells (schedule A).
 */
import type { RoleCode } from "@/lib/auth/permissions";
import { MATRIX_TASKS } from "./matrix-tasks";
import type { MatrixTask } from "./matrix";

/** A time of day: a bell event code plus minutes. */
export interface At {
  event: string;
  offset: number;
}

/** Who an alert goes to: the person doing the task ("assignee") or the holders of a role. */
export type Recipient = "assignee" | RoleCode;

export interface AlertStep {
  /** 1 reminder to the person, 2 Head of Office, 3 Principal, 4 HR (Control Engine rule 3). */
  level: 1 | 2 | 3 | 4;
  /** Second alert at the same level (its key and receipt are separate), e.g. "b". */
  tag?: string;
  /** When the alert starts; "routineStart" = the routine row's start, "due" = the task deadline. */
  at: At | "routineStart" | "due";
  to: Recipient[];
}

/**
 * One daily task item, or one per routine row (period changes, breaks):
 * - "single": one item per building and day (A+B buildings: the earliest or latest schedule time);
 * - "routine": one item per matching row of the year's routine ("Routine - Supervisors" sheet),
 *   per schedule; its deadline is the end of the row (event + offset + duration).
 */
export type Slots =
  | { kind: "single"; due: At; combine: "earliest" | "latest" }
  | { kind: "routine"; events: RegExp };

export interface LiveRule {
  slots: Slots;
  alerts: AlertStep[];
  /** Third late or missed arrival in a calendar month alerts HR (task 17). */
  repeatToHr?: number;
  /** Only for buildings with bus students. */
  busOnly?: boolean;
  /**
   * Closed by its record, not by a confirmation tap: the bus check ("bus") or the last class
   * register completed ("registers") or the last parent call ("calls"). The screen links to the
   * record instead of Confirm.
   */
  record?: "bus" | "registers" | "calls";
}

/**
 * Not done by 3:30 pm = Missed; done after the deadline but by then = Done late
 * (decided by the Principal, 14 Dec 2026). 3:30 pm = daily report deadline (2:30) + 60 minutes.
 */
export const MISSED_AT: At = { event: "REPORT_DEADLINE", offset: 60 };

/** Daily tasks closed by a confirmation tap (step 4) or by their record in the app (attendance, step 6). */
export const LIVE_RULES: Record<number, LiveRule> = {
  // 6:40 reminder; 6:45 deadline; 6:50 Head of Office and substitutions officer; 3 in a month: HR.
  17: {
    slots: { kind: "single", due: { event: "DAY_START", offset: 0 }, combine: "earliest" },
    alerts: [
      { level: 1, at: { event: "DAY_START", offset: -5 }, to: ["assignee"] },
      { level: 2, at: { event: "DAY_START", offset: 5 }, to: ["HEAD_SCO", "SUBSTITUTIONS"] },
    ],
    repeatToHr: 3,
  },
  // 7:10 reminder; 7:15 deadline; 7:20 Head of Office.
  18: {
    slots: { kind: "single", due: { event: "ASM_START", offset: 0 }, combine: "earliest" },
    alerts: [
      { level: 1, at: { event: "ASM_START", offset: -5 }, to: ["assignee"] },
      { level: 2, at: { event: "ASM_START", offset: 5 }, to: ["HEAD_SCO"] },
    ],
  },
  // Bus students first (step 6): 7:40 reminder; 7:45 bus roster collector and Head of Office;
  // 7:55 Principal (a child may be left on a bus).
  20: {
    slots: { kind: "single", due: { event: "BUS_ROSTER", offset: 0 }, combine: "earliest" },
    alerts: [
      { level: 1, at: { event: "BUS_ROSTER", offset: -5 }, to: ["assignee"] },
      { level: 2, at: { event: "BUS_ROSTER", offset: 0 }, to: ["BUS_COLLECTOR", "HEAD_SCO"] },
      { level: 3, at: { event: "BUS_ROSTER", offset: 10 }, to: ["PRINCIPAL"] },
    ],
    busOnly: true,
    record: "bus",
  },
  // Attendance for every class (step 6): 7:55 reminder; 8:00 supervisor and attendance checker;
  // 8:15 Head of Office.
  22: {
    slots: { kind: "single", due: { event: "ATT_DEADLINE", offset: 0 }, combine: "earliest" },
    alerts: [
      { level: 1, at: { event: "ATT_DEADLINE", offset: -5 }, to: ["assignee"] },
      { level: 1, tag: "b", at: { event: "ATT_DEADLINE", offset: 0 }, to: ["assignee", "ATT_CHECKER"] },
      { level: 2, at: { event: "ATT_DEADLINE", offset: 15 }, to: ["HEAD_SCO"] },
    ],
    record: "registers",
  },
  // Parents of absent students called (step 7): 8:20 reminder with the remaining names; 8:30 Head of Office.
  23: {
    slots: { kind: "single", due: { event: "CALLS_DEADLINE", offset: 0 }, combine: "earliest" },
    alerts: [
      { level: 1, at: { event: "CALLS_DEADLINE", offset: -10 }, to: ["assignee"] },
      { level: 2, at: { event: "CALLS_DEADLINE", offset: 0 }, to: ["HEAD_SCO"] },
    ],
    record: "calls",
  },
  // Every change of period: bell alert to the supervisor.
  25: {
    slots: { kind: "routine", events: /^P\d+_END$/ },
    alerts: [{ level: 1, at: "routineStart", to: ["assignee"] }],
  },
  // Breaks: bell alert; Head of Office when not confirmed by the end of the routine row.
  26: {
    slots: { kind: "routine", events: /^BRK_(START|END)$/ },
    alerts: [
      { level: 1, at: "routineStart", to: ["assignee"] },
      { level: 2, at: "due", to: ["HEAD_SCO"] },
    ],
  },
  // Reminder at dismissal + 30 min; not done: Head of Office (at 3:30 pm).
  38: {
    slots: { kind: "single", due: { event: "DIS_END", offset: 30 }, combine: "latest" },
    alerts: [
      { level: 1, at: { event: "DIS_END", offset: 30 }, to: ["assignee"] },
      { level: 2, at: MISSED_AT, to: ["HEAD_SCO"] },
    ],
  },
};

/** Task 39: an absence recorded without cover. 6:55 substitutions officer, 7:15 Head of Office, 7:30 Principal. */
export const COVER_TASK = 39;
export const COVER_RULE = {
  due: { event: "ASM_START", offset: 0 } as At,
  alerts: [
    { level: 1, at: { event: "DAY_START", offset: 10 }, to: ["SUBSTITUTIONS"] },
    { level: 2, at: { event: "ASM_START", offset: 0 }, to: ["HEAD_SCO"] },
    { level: 3, at: { event: "ASM_END", offset: 0 }, to: ["PRINCIPAL"] },
  ] satisfies AlertStep[],
};

/**
 * Task 24: one item per attendance follow-up case (step 7). Supervisor and counsellor at once; Head of
 * Office when the parent contacts are not made by the end of the day (3:30 pm). The last absence
 * limit and the long absence limit also reach the Principal at once (see caseNotices in engine.ts).
 */
export const CASE_TASK = 24;

/** Students missing from a lesson belong to the attendance check of task 22 (its cross-check: a teacher flags a mismatch). */
export const CHECK_TASK = 22;

/**
 * Daily tasks closed by forms built in later steps: shown on the timeline at their deadline,
 * marked "arrives with its form", with no alerts until then.
 */
export const COMING: Record<number, { at: At; step: number }> = {
  19: { at: { event: "BUS_ROSTER", offset: 0 }, step: 10 },
  21: { at: { event: "P1_START", offset: 20 }, step: 10 },
  30: { at: { event: "P4_END", offset: 0 }, step: 10 },
  36: { at: { event: "CLEAN_FINAL", offset: 0 }, step: 10 },
  37: { at: { event: "BUS_HANDOVER", offset: 0 }, step: 10 },
  40: { at: { event: "REPORT_DEADLINE", offset: 0 }, step: 11 },
};

export const LIVE_TASKS = Object.keys(LIVE_RULES).map(Number);

export const taskInfo = (no: number): MatrixTask => {
  const t = MATRIX_TASKS.find((x) => x.no === no);
  if (!t) throw new Error(`Task ${no} is not in the matrix.`);
  return t;
};

/** Missed daily reports, counted across the year (Control Engine rule 6). */
export type WarningStep = "verbal" | "written" | "final_written" | "hr_meeting";
export function warningForMiss(nth: number): WarningStep {
  if (!Number.isInteger(nth) || nth < 1) throw new Error(`Invalid miss count: ${nth}`);
  return nth === 1 ? "verbal" : nth === 2 ? "written" : nth === 3 ? "final_written" : "hr_meeting";
}
