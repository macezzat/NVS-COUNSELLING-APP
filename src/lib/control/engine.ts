/**
 * Control engine: a building's tasks for one day, their states and their active alerts.
 * Pure: the year setup, the day's records and the time are passed in (minutes after midnight,
 * Bahrain time). States are worked out from timestamps, never typed (Control Engine rule 2).
 */
import { isSchoolDay } from "@/lib/setup/school-days";
import type { BellEvent, Building, YearSetup } from "@/lib/setup/types";
import { type BellTable, type Schedule, eventTime, schedulesOf } from "@/lib/time/bell";
import {
  type AlertStep,
  type At,
  CASE_TASK,
  CHECK_TASK,
  COMING,
  COVER_RULE,
  COVER_TASK,
  LIVE_RULES,
  MISSED_AT,
  type Recipient,
  taskInfo,
} from "./definitions";

export type TaskState = "due" | "done_on_time" | "done_late" | "missed" | "excused";

export interface Confirmation {
  taskNo: number;
  slot: string;
  /** Minutes after midnight (Bahrain) when it was confirmed. */
  atMinutes: number;
}

export interface DayAbsence {
  /** The building's supervisor is recorded absent. */
  supervisorAbsent: boolean;
  /** Minutes after midnight when the cover was assigned; null = no cover yet. */
  coverAssignedAt: number | null;
}

export interface ActiveAlert {
  key: string;
  taskNo: number;
  slot: string;
  level: AlertStep["level"];
  to: Recipient[];
  atMinutes: number;
}

export interface DayItem {
  taskNo: number;
  /** "" for one item a day; the routine event code (with ":A"/":B" when schedules differ). */
  slot: string;
  schedule: Schedule | null;
  titleEn: string;
  titleAr: string;
  kind: "live" | "coming" | "cover" | "case" | "check";
  /** Start of the routine row (period changes, breaks); otherwise the deadline. */
  startMinutes: number;
  dueMinutes: number;
  missedMinutes: number;
  doneMinutes: number | null;
  /** null for tasks whose form arrives in a later step. */
  state: TaskState | null;
  /** The follow-up case (kind "case"). */
  case?: CaseInfo;
  /** The student to look for, or the register to check (kind "check"). */
  check?: DayCheck;
  /** Build step that brings the task's form (kind "coming"). */
  step?: number;
  alerts: ActiveAlert[];
}

export interface CaseInfo {
  id: string;
  kind: string;
  reached: number;
  term: number;
  studentNo: string;
  nameEn: string;
  nameAr: string;
  classCode: string;
}

/** An attendance follow-up case: when it opened and when its parent contacts were complete (Bahrain time). */
export interface DayCase extends CaseInfo {
  openedOn: string;
  openedAt: number;
  doneOn: string | null;
  doneAt: number | null;
  /** The last absence limit (7) or the long absence limit (10): tell the Principal. */
  toPrincipal: boolean;
}

/** A student about whom a lesson and the morning register disagree (task 22), on the day of the lesson. */
export interface DayCheck {
  id: string;
  kind: "missing" | "register";
  studentNo: string;
  nameEn: string;
  nameAr: string;
  classCode: string;
  period: number;
  /** Minutes after midnight (Bahrain). */
  openedAt: number;
  result: string | null;
  doneAt: number | null;
}

export interface DayInput {
  date: string;
  setup: Pick<YearSetup, "year" | "calendar" | "bells" | "routine">;
  building: Pick<Building, "code" | "schedule" | "hasBus">;
  confirmations: Confirmation[];
  absence: DayAbsence | null;
  /** Follow-up cases of the building (task 24). */
  cases?: DayCase[];
  /** Students missing from a lesson, and minutes allowed for a result (target LESSON_CHECK_MIN). */
  checks?: DayCheck[];
  checkMinutes?: number | null;
  /**
   * Minutes after midnight now, for this date: Infinity for a past day, -Infinity for a future day.
   */
  now: number;
  /** Late or missed arrivals earlier in the same calendar month (task 17 repeat rule). */
  earlierLateArrivals?: number;
}

export const bellTable = (bells: BellEvent[]): BellTable =>
  Object.fromEntries(bells.map((b) => [b.code, { ...(b.timeA ? { A: b.timeA } : {}), ...(b.timeB ? { B: b.timeB } : {}) }]));

export function isTeachingDay(date: string, setup: Pick<YearSetup, "year" | "calendar">): boolean {
  return date >= setup.year.firstDay && date <= setup.year.lastDay && isSchoolDay(date, setup.year.weekendDays, setup.calendar);
}

function timeFor(table: BellTable, schedules: Schedule[], at: At, combine: "earliest" | "latest"): number | null {
  const times = schedules.flatMap((s) => {
    const m = table[at.event] ? eventTime(table, at.event, s, at.offset) : null;
    return m === null ? [] : [m];
  });
  if (!times.length) return null;
  return combine === "earliest" ? Math.min(...times) : Math.max(...times);
}

/** A task's state from its deadline, the 3:30 pm cut-off, its confirmation and the time now. */
export function taskState(dueMinutes: number, missedMinutes: number, doneMinutes: number | null, excused: boolean, now: number): TaskState {
  if (doneMinutes !== null && doneMinutes <= missedMinutes) return doneMinutes <= dueMinutes ? "done_on_time" : "done_late";
  if (excused) return "excused";
  return now >= missedMinutes ? "missed" : "due";
}

/** "S00001_ABS3", "S00001_LATE3T1": the case's part of an alert key. */
const CASE_CODE: Record<string, string> = { absence: "ABS", excused: "EXC", late: "LATE", long: "LONG" };
export const caseSlot = (c: CaseInfo) => `${c.studentNo}_${CASE_CODE[c.kind]}${c.reached}${c.term ? `T${c.term}` : ""}`;

type CaseContext = Pick<DayInput, "setup" | "building">;
const caseTimes = ({ setup, building }: CaseContext) => {
  const table = bellTable(setup.bells);
  const schedules = schedulesOf(building.schedule);
  return {
    missed: timeFor(table, schedules, MISSED_AT, "latest"),
    start: timeFor(table, schedules, { event: "DAY_START", offset: 0 }, "earliest") ?? 0,
  };
};

/**
 * The school day a case belongs to: the day it opened, or the next school day when it opened after
 * 3:30 pm or on a day without school (a correction of an earlier register).
 */
export function caseDay(c: Pick<DayCase, "openedOn" | "openedAt">, ctx: CaseContext): { date: string; at: number } | null {
  const { missed, start } = caseTimes(ctx);
  if (missed === null) return null;
  if (isTeachingDay(c.openedOn, ctx.setup) && c.openedAt < missed) return { date: c.openedOn, at: c.openedAt };
  for (const d = new Date(`${c.openedOn}T00:00:00Z`); ; ) {
    d.setUTCDate(d.getUTCDate() + 1);
    const date = d.toISOString().slice(0, 10);
    if (date > ctx.setup.year.lastDay) return null;
    if (isTeachingDay(date, ctx.setup)) return { date, at: start };
  }
}

/** A case on one day's list: from the day it opened until its parent contacts are made. */
export function caseItem(date: string, c: DayCase, ctx: CaseContext, now: number): DayItem | null {
  const day = caseDay(c, ctx);
  const { missed, start } = caseTimes(ctx);
  if (!day || missed === null || day.date > date || (c.doneOn && c.doneOn < date)) return null;
  const first = day.date === date;
  const doneAt = c.doneOn === date ? c.doneAt : null;
  const state: TaskState = doneAt !== null ? (first && doneAt <= missed ? "done_on_time" : "done_late") : first && now < missed ? "due" : "missed";
  const from = first ? day.at : start;
  const slot = caseSlot(c);
  // The key carries the day the case opened, so an acknowledged alert stays acknowledged.
  const alert = (level: AlertStep["level"], to: Recipient[], atMinutes: number, tag = ""): ActiveAlert => ({
    key: `${day.date}|${ctx.building.code}|${CASE_TASK}|${slot}|L${level}${tag}`, taskNo: CASE_TASK, slot, level, to, atMinutes,
  });
  const alerts: ActiveAlert[] = [];
  if (isOpen(state) && now >= from) alerts.push(alert(1, ["assignee", "SOCIAL_COUNSELLOR"], from));
  if (state === "missed" && now >= from) alerts.push(alert(2, ["HEAD_SCO"], first ? missed : from));
  const t = taskInfo(CASE_TASK);
  return {
    taskNo: CASE_TASK, slot, schedule: null, titleEn: t.titleEn, titleAr: t.titleAr, kind: "case", case: c,
    startMinutes: from, dueMinutes: missed, missedMinutes: missed, doneMinutes: doneAt, state, alerts,
  };
}

/**
 * Cases the Principal is told about at once (and the Head of Office for a long absence), whether or
 * not the supervisor and counsellor have already acted. Shown until acknowledged.
 */
export function caseNotices(date: string, c: DayCase, ctx: CaseContext, now: number): { item: DayItem; alerts: ActiveAlert[]; day: string } | null {
  const day = caseDay(c, ctx);
  if (!c.toPrincipal || !day || day.date > date || (day.date === date && now < day.at)) return null;
  const item = caseItem(date, c, ctx, now) ?? { ...caseItem(day.date, { ...c, doneOn: null, doneAt: null }, ctx, Infinity)!, state: "done_on_time" as const, alerts: [] };
  const slot = caseSlot(c);
  const alert = (level: AlertStep["level"], to: Recipient[], tag: string): ActiveAlert => ({
    key: `${day.date}|${ctx.building.code}|${CASE_TASK}|${slot}|L${level}${tag}`, taskNo: CASE_TASK, slot, level, to, atMinutes: item.startMinutes,
  });
  return { item, day: day.date, alerts: [alert(3, ["PRINCIPAL"], ""), ...(c.kind === "long" ? [alert(2, ["HEAD_SCO"], "n")] : [])] };
}

/** "S00001_P3" (missing) or "S00001_P3R" (check the register): the check's part of an alert key. */
export const checkSlot = (c: DayCheck) => `${c.studentNo}_P${c.period}${c.kind === "register" ? "R" : ""}`;

/**
 * A check on the list of its day. Missing: supervisor and counsellor at once, Head of Office when the
 * minutes for a result are over; "not found in school": Head of Office and Principal at once.
 * A register to check goes to the supervisor only.
 */
export function checkItem(date: string, c: DayCheck, ctx: CaseContext, limit: number | null, now: number): DayItem | null {
  const { missed: cutOff } = caseTimes(ctx);
  if (cutOff === null) return null;
  const due = limit === null ? Math.max(cutOff, c.openedAt) : c.openedAt + limit;
  const missed = Math.max(cutOff, due);
  const state = taskState(due, missed, c.doneAt, false, now);
  const slot = checkSlot(c);
  const alert = (level: AlertStep["level"], to: Recipient[], atMinutes: number, tag = ""): ActiveAlert => ({
    key: `${date}|${ctx.building.code}|${CHECK_TASK}|${slot}|L${level}${tag}`, taskNo: CHECK_TASK, slot, level, to, atMinutes,
  });
  const alerts: ActiveAlert[] = [];
  if (c.doneAt === null && now >= c.openedAt) alerts.push(alert(1, c.kind === "missing" ? ["assignee", "SOCIAL_COUNSELLOR"] : ["assignee"], c.openedAt));
  if (c.doneAt === null && c.kind === "missing" && limit !== null && now >= due) alerts.push(alert(2, ["HEAD_SCO"], due));
  if (c.doneAt !== null && c.result === "not_found") alerts.push(alert(2, ["HEAD_SCO"], c.doneAt, "n"), alert(3, ["PRINCIPAL"], c.doneAt));
  const t = taskInfo(CHECK_TASK);
  return {
    taskNo: CHECK_TASK, slot, schedule: null, titleEn: t.titleEn, titleAr: t.titleAr, kind: "check", check: c,
    startMinutes: c.openedAt, dueMinutes: due, missedMinutes: missed, doneMinutes: c.doneAt, state, alerts,
  };
}

const isOpen = (s: TaskState | null) => s === "due" || s === "missed";

export function dayPlan(input: DayInput): DayItem[] {
  const { date, setup, building, now } = input;
  if (!isTeachingDay(date, setup)) return [];
  const table = bellTable(setup.bells);
  const schedules = schedulesOf(building.schedule);
  const missed = timeFor(table, schedules, MISSED_AT, "latest");
  if (missed === null) return [];
  const done = new Map(input.confirmations.map((c) => [`${c.taskNo}|${c.slot}`, c.atMinutes]));
  const excused = !!input.absence?.supervisorAbsent && input.absence.coverAssignedAt === null;
  const items: DayItem[] = [];
  const key = (no: number, slot: string, level: number, tag = "") => `${date}|${building.code}|${no}|${slot}|L${level}${tag}`;

  const add = (no: number, slot: string, schedule: Schedule | null, start: number, due: number, steps: AlertStep[], doneAt: number | null, isExcused: boolean, kind: DayItem["kind"]) => {
    const t = taskInfo(no);
    const state = taskState(due, missed, doneAt, isExcused, now);
    const alerts: ActiveAlert[] = [];
    if (isOpen(state)) {
      for (const step of steps) {
        const at = step.at === "due" ? due : step.at === "routineStart" ? start : timeFor(table, schedules, step.at, "earliest");
        if (at !== null && now >= at) alerts.push({ key: key(no, slot, step.level, step.tag), taskNo: no, slot, level: step.level, to: step.to, atMinutes: at });
      }
    }
    items.push({ taskNo: no, slot, schedule, titleEn: t.titleEn, titleAr: t.titleAr, kind, startMinutes: start, dueMinutes: due, missedMinutes: missed, doneMinutes: doneAt, state, alerts });
    return items[items.length - 1];
  };

  for (const [noText, rule] of Object.entries(LIVE_RULES)) {
    const no = Number(noText);
    if (rule.busOnly && !building.hasBus) continue;
    if (rule.slots.kind === "single") {
      const due = timeFor(table, schedules, rule.slots.due, rule.slots.combine);
      if (due === null) continue;
      const item = add(no, "", null, due, due, rule.alerts, done.get(`${no}|`) ?? null, excused, "live");
      // Third late or missed arrival in a calendar month: HR (task 17).
      const late = item.state === "done_late" || item.state === "missed" || (item.state === "due" && now > due);
      if (rule.repeatToHr && late && (input.earlierLateArrivals ?? 0) + 1 >= rule.repeatToHr) {
        item.alerts.push({ key: key(no, "", 4), taskNo: no, slot: "", level: 4, to: ["HR_HEAD"], atMinutes: item.doneMinutes ?? due });
      }
      continue;
    }
    // One item per routine row and schedule; identical times in an A+B building become one item.
    const rows = new Map<string, { schedule: Schedule | null; start: number; due: number; code: string }>();
    for (const s of schedules) {
      for (const r of setup.routine) {
        if (!rule.slots.events.test(r.eventCode)) continue;
        if (!(r.appliesTo === "All" || r.appliesTo === s || (r.appliesTo === "Bus" && building.hasBus))) continue;
        const start = table[r.eventCode] ? eventTime(table, r.eventCode, s, r.offsetMinutes) : null;
        if (start === null) continue;
        const same = rows.get(r.eventCode);
        if (same && same.start === start) {
          same.schedule = null;
          continue;
        }
        rows.set(same ? `${r.eventCode}:${s}` : r.eventCode, { schedule: s, start, due: start + r.durationMinutes, code: r.eventCode });
      }
    }
    // Give both schedules a suffix when their times differ.
    const slots = [...rows.entries()].map(([k, v]) => {
      const split = rows.has(`${v.code}:A`) || rows.has(`${v.code}:B`);
      const slot = split && !k.includes(":") ? `${v.code}:${v.schedule}` : k;
      return { ...v, slot };
    });
    for (const r of slots) add(no, r.slot, r.schedule, r.start, r.due, rule.alerts, done.get(`${no}|${r.slot}`) ?? null, excused, "live");
  }

  // Task 39: the supervisor is absent; cover to be assigned by 7:15.
  if (input.absence?.supervisorAbsent) {
    const due = timeFor(table, schedules, COVER_RULE.due, "earliest");
    if (due !== null) add(COVER_TASK, "", null, due, due, COVER_RULE.alerts, input.absence.coverAssignedAt, false, "cover");
  }

  // Task 24: the attendance follow-up cases.
  for (const c of input.cases ?? []) {
    const item = caseItem(date, c, input, now);
    if (item) items.push(item);
  }

  // Task 22: students missing from a lesson.
  for (const c of input.checks ?? []) {
    const item = checkItem(date, c, input, input.checkMinutes ?? null, now);
    if (item) items.push(item);
  }

  // Tasks whose form comes in a later step: on the timeline, no state and no alerts yet.
  for (const [noText, c] of Object.entries(COMING)) {
    const at = timeFor(table, schedules, c.at, "latest");
    if (at === null) continue;
    const t = taskInfo(Number(noText));
    items.push({ taskNo: Number(noText), slot: "", schedule: null, titleEn: t.titleEn, titleAr: t.titleAr, kind: "coming", startMinutes: at, dueMinutes: at, missedMinutes: missed, doneMinutes: null, state: null, step: c.step, alerts: [] });
  }

  return items.sort((a, b) => a.startMinutes - b.startMinutes || a.taskNo - b.taskNo || a.slot.localeCompare(b.slot));
}

/** Whether a person receives an alert: as the one doing the task, or by holding one of its roles there. */
export function receives(
  alert: Pick<ActiveAlert, "to">,
  person: { isAssignee: boolean; roles: { code: string; buildingCode: string | null }[] },
  buildingCode: string,
): boolean {
  return alert.to.some((r) =>
    r === "assignee" ? person.isAssignee : person.roles.some((g) => g.code === r && (g.buildingCode === null || g.buildingCode === buildingCode)),
  );
}

export const countByState = (items: DayItem[]) => {
  const out: Record<TaskState, number> = { due: 0, done_on_time: 0, done_late: 0, missed: 0, excused: 0 };
  for (const i of items) if (i.state) out[i.state]++;
  return out;
};
