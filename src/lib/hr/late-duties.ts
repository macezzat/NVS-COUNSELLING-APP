/**
 * Late duties (build step 8C, part 2): each evening the database keeps every timed duty of a building's day
 * that reached alert level 2 or higher (Head of Office, Principal, HR). Facts, not an escalation level.
 * Pure, and worked out by the control engine itself, so the levels are the ones the alerts used. The nightly
 * job (app.duty_day in 20261218091000_hr_functions.sql) works it out again from the table duty_rules;
 * an access-rule test compares both.
 */
import { type DayInput, dayPlan } from "@/lib/control/engine";
import { LIVE_RULES } from "@/lib/control/definitions";

export interface DutyLevel {
  taskNo: number;
  slot: string;
  dueMinutes: number;
  /** null when not done by 3:30 pm (missed). */
  doneMinutes: number | null;
  /** The highest alert level reached before it was done; 0 when none. */
  level: number;
}

const highest = (levels: number[]) => levels.reduce((a, b) => Math.max(a, b), 0);

/** The supervisor's timed duties of a past day with the highest level each reached. Excused days give nothing. */
export function dutyLevels(input: Omit<DayInput, "now" | "cases" | "checks">): DutyLevel[] {
  const after = dayPlan({ ...input, now: Infinity });
  return after
    .filter((i) => i.kind === "live" && Object.hasOwn(LIVE_RULES, i.taskNo) && i.state !== "excused" && i.state !== null)
    .map((i) => {
      const done = i.state === "done_on_time" || i.state === "done_late" ? i.doneMinutes : null;
      // The alerts that were open just before it was done; all of them when it was missed.
      const others = input.confirmations.filter((c) => !(c.taskNo === i.taskNo && c.slot === i.slot));
      const before = done === null ? i : dayPlan({ ...input, confirmations: others, now: done - 0.5 }).find((x) => x.taskNo === i.taskNo && x.slot === i.slot);
      return { taskNo: i.taskNo, slot: i.slot, dueMinutes: i.dueMinutes, doneMinutes: done, level: highest((before?.alerts ?? []).map((a) => a.level)) };
    });
}

/** What the evening keeps: level 2 and above. */
export const lateDuties = (levels: DutyLevel[]) => levels.filter((d) => d.level >= 2);
