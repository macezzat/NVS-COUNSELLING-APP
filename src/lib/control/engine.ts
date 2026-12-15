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
  kind: "live" | "coming" | "cover";
  /** Start of the routine row (period changes, breaks); otherwise the deadline. */
  startMinutes: number;
  dueMinutes: number;
  missedMinutes: number;
  doneMinutes: number | null;
  /** null for tasks whose form arrives in a later step. */
  state: TaskState | null;
  /** Build step that brings the task's form (kind "coming"). */
  step?: number;
  alerts: ActiveAlert[];
}

export interface DayInput {
  date: string;
  setup: Pick<YearSetup, "year" | "calendar" | "bells" | "routine">;
  building: Pick<Building, "code" | "schedule" | "hasBus">;
  confirmations: Confirmation[];
  absence: DayAbsence | null;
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
