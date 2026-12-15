import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import type { YearSetup } from "@/lib/setup/types";
import { formatClock } from "@/lib/time/bell";
import { warningForMiss, LIVE_TASKS } from "./definitions";
import { type DayInput, dayPlan, receives, taskState } from "./engine";
import { MATRIX_FILE, readMatrixFile } from "./matrix";
import { MATRIX_TASKS } from "./matrix-tasks";

const DAY = "2026-11-10"; // a Tuesday in term
const setupFor = (day = DAY): YearSetup => {
  const { setup, issues } = readYearSetup(buildXlsx(controlTestSheets(day)));
  if (!setup) throw new Error(JSON.stringify(issues.filter((i) => i.level === "error")));
  return setup;
};
const B7 = { code: "B7", schedule: "A" as const, hasBus: false };
const B6 = { code: "B6", schedule: "A+B" as const, hasBus: true };
const plan = (over: Partial<DayInput> = {}) =>
  dayPlan({ date: DAY, setup: setupFor(), building: B7, confirmations: [], absence: null, now: 9 * 60, ...over });
const clock = (m: number) => formatClock(m);
const item = (items: ReturnType<typeof plan>, no: number, slot = "") => items.find((i) => i.taskNo === no && i.slot === slot)!;

describe("task list from the matrix", () => {
  it("matches the workflow matrix file (run npm run gen:tasks after a new matrix version)", () => {
    expect(readMatrixFile(new Uint8Array(readFileSync(MATRIX_FILE)))).toEqual(MATRIX_TASKS);
    expect(MATRIX_TASKS.map((t) => t.no)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  });
  it("only daily tasks are live", () => {
    for (const no of LIVE_TASKS) expect(MATRIX_TASKS.find((t) => t.no === no)?.stage).toBe("Daily");
  });
});

describe("daily task list", () => {
  it("has no tasks on a weekend day or a holiday", () => {
    const setup = setupFor();
    const weekend = setup.year.weekendDays[0];
    const d = new Date(`${DAY}T00:00:00Z`);
    while (d.getUTCDay() !== weekend) d.setUTCDate(d.getUTCDate() + 1);
    expect(plan({ date: d.toISOString().slice(0, 10) })).toEqual([]);
    expect(plan({ date: "2027-03-08" })).toEqual([]); // spring break
    expect(plan({ date: "2026-08-20" })).toEqual([]); // before the first day for students
  });

  it("builds the confirm tasks, period changes and breaks of a schedule A building in time order", () => {
    const items = plan();
    expect(items.filter((i) => i.kind === "live").map((i) => `${i.taskNo}${i.slot ? ":" + i.slot : ""}@${clock(i.startMinutes)}`)).toEqual([
      "17@06:45",
      "18@07:15",
      "22@08:00",
      "25:P1_END@08:20",
      "23@08:30",
      "26:BRK_START@09:10",
      "25:P4_END@11:20",
      "38@14:00",
    ]);
    expect(item(items, 26, "BRK_START").dueMinutes).toBe(9 * 60 + 15); // end of the 5-minute routine row
    expect(items.some((i) => i.kind === "coming" && i.taskNo === 40 && i.step === 11)).toBe(true);
  });

  it("gives an A+B building both schedules, as one item when the times are the same", () => {
    const items = dayPlan({ date: DAY, setup: setupFor(), building: B6, confirmations: [], absence: null, now: 0 });
    const slots = items.filter((i) => i.taskNo === 26 || i.taskNo === 25).map((i) => `${i.slot}@${clock(i.startMinutes)}`);
    expect(slots).toEqual(["P1_END@08:20", "BRK_START:A@09:10", "BRK_START:B@10:00", "P4_END@11:20"]);
    expect(item(items, 38).dueMinutes).toBe(14 * 60 + 30); // latest dismissal (B 14:00) + 30
  });
});

describe("states from timestamps", () => {
  it("on time, late, missed at 3:30 pm, excused", () => {
    expect(taskState(405, 930, 400, false, 500)).toBe("done_on_time");
    expect(taskState(405, 930, 405, false, 500)).toBe("done_on_time");
    expect(taskState(405, 930, 406, false, 500)).toBe("done_late");
    expect(taskState(405, 930, 931, false, 1000)).toBe("missed"); // confirmed after 3:30 does not count
    expect(taskState(405, 930, null, false, 929)).toBe("due");
    expect(taskState(405, 930, null, false, 930)).toBe("missed");
    expect(taskState(405, 930, null, true, 1000)).toBe("excused");
  });
  it("uses the 3:30 pm cut-off from the bell times (report deadline + 60)", () => {
    expect(clock(item(plan(), 17).missedMinutes)).toBe("15:30");
  });
  it("a confirmation closes its item", () => {
    const items = plan({ confirmations: [{ taskNo: 17, slot: "", atMinutes: 6 * 60 + 50 }, { taskNo: 25, slot: "P1_END", atMinutes: 8 * 60 + 21 }] });
    expect(item(items, 17).state).toBe("done_late");
    expect(item(items, 25, "P1_END").state).toBe("done_on_time");
    expect(item(items, 18).state).toBe("due");
  });
  it("absent supervisor without cover: tasks excused and the cover task alerts; with cover: normal states", () => {
    const absent = plan({ now: 7 * 60 + 40, absence: { supervisorAbsent: true, coverAssignedAt: null } });
    expect(item(absent, 17).state).toBe("excused");
    expect(item(absent, 17).alerts).toEqual([]);
    expect(item(absent, 39).alerts.map((a) => `${a.level}@${clock(a.atMinutes)}:${a.to}`)).toEqual([
      "1@06:55:SUBSTITUTIONS",
      "2@07:15:HEAD_SCO",
      "3@07:30:PRINCIPAL",
    ]);
    const covered = plan({ now: 7 * 60 + 40, absence: { supervisorAbsent: true, coverAssignedAt: 7 * 60 } });
    expect(item(covered, 17).state).toBe("due");
    expect(item(covered, 39).state).toBe("done_on_time");
  });
});

describe("alerts (escalation ladder)", () => {
  const at = (now: number) => item(plan({ now }), 17).alerts.map((a) => `${a.level}@${clock(a.atMinutes)}:${a.to.join("+")}`);
  it("arrival: nothing before 6:40, reminder at 6:40, Head of Office and substitutions officer at 6:50", () => {
    expect(at(6 * 60 + 39)).toEqual([]);
    expect(at(6 * 60 + 40)).toEqual(["1@06:40:assignee"]);
    expect(at(6 * 60 + 50)).toEqual(["1@06:40:assignee", "2@06:50:HEAD_SCO+SUBSTITUTIONS"]);
  });
  it("duty: 7:10 reminder, 7:20 Head of Office; none once confirmed", () => {
    expect(item(plan({ now: 7 * 60 + 20 }), 18).alerts.map((a) => clock(a.atMinutes))).toEqual(["07:10", "07:20"]);
    expect(item(plan({ now: 7 * 60 + 20, confirmations: [{ taskNo: 18, slot: "", atMinutes: 7 * 60 + 12 }] }), 18).alerts).toEqual([]);
  });
  it("break: bell alert at the start, Head of Office at the end of the row", () => {
    expect(item(plan({ now: 9 * 60 + 15 }), 26, "BRK_START").alerts.map((a) => `${a.level}@${clock(a.atMinutes)}`)).toEqual(["1@09:10", "2@09:15"]);
  });
  it("closing: reminder at dismissal + 30, Head of Office at 3:30 pm", () => {
    expect(item(plan({ now: 15 * 60 + 30 }), 38).alerts.map((a) => `${a.level}@${clock(a.atMinutes)}`)).toEqual(["1@14:00", "2@15:30"]);
  });
  it("third late arrival in a month alerts HR", () => {
    const late = { confirmations: [{ taskNo: 17, slot: "", atMinutes: 6 * 60 + 55 }] };
    expect(item(plan({ ...late, earlierLateArrivals: 1 }), 17).alerts).toEqual([]);
    expect(item(plan({ ...late, earlierLateArrivals: 2 }), 17).alerts.map((a) => `${a.level}:${a.to}`)).toEqual(["4:HR_HEAD"]);
  });
  it("goes to the person doing the task or the holders of the role there", () => {
    const a = { to: ["assignee", "HEAD_SCO"] as const };
    expect(receives({ to: [...a.to] }, { isAssignee: true, roles: [] }, "B7")).toBe(true);
    expect(receives({ to: [...a.to] }, { isAssignee: false, roles: [{ code: "HEAD_SCO", buildingCode: null }] }, "B7")).toBe(true);
    expect(receives({ to: ["SUBSTITUTIONS"] }, { isAssignee: false, roles: [{ code: "HEAD_SCO", buildingCode: null }] }, "B7")).toBe(false);
    expect(receives({ to: ["SOCIAL_COUNSELLOR"] }, { isAssignee: false, roles: [{ code: "SOCIAL_COUNSELLOR", buildingCode: "B6" }] }, "B7")).toBe(false);
  });
});

describe("matrix times with the 2026-27 bells (schedule A)", () => {
  it("resolve to the clock times written in the matrix", () => {
    const { setup } = readYearSetup(new Uint8Array(readFileSync("docs/spec/workflow/00-FRM-03 NVS Annual Setup Workbook 2026-27 v0.2.xlsx")));
    const items = dayPlan({
      date: "2026-09-01",
      setup: setup!,
      building: { code: "B2", schedule: "A", hasBus: true },
      confirmations: [],
      absence: { supervisorAbsent: true, coverAssignedAt: null },
      now: Infinity,
    });
    const times = (no: number) => item(items, no).alerts.map((a) => clock(a.atMinutes));
    expect(times(39)).toEqual(["06:55", "07:15", "07:30"]);
    const present = dayPlan({ date: "2026-09-01", setup: setup!, building: { code: "B2", schedule: "A", hasBus: true }, confirmations: [], absence: null, now: Infinity });
    const t = (no: number) => item(present, no).alerts.map((a) => clock(a.atMinutes));
    expect(t(17)).toEqual(["06:40", "06:50"]);
    expect(t(18)).toEqual(["07:10", "07:20"]);
    expect(clock(item(present, 38).dueMinutes)).toBe("14:00"); // dismissal 13:30 + 30
    expect(clock(item(present, 17).missedMinutes)).toBe("15:30");
  });
});

describe("missed daily report warnings (counted across the year)", () => {
  it("verbal, written, final written, then an HR meeting for every further miss", () => {
    expect([1, 2, 3, 4, 5, 6].map(warningForMiss)).toEqual(["verbal", "written", "final_written", "hr_meeting", "hr_meeting", "hr_meeting"]);
    expect(() => warningForMiss(0)).toThrow();
  });
});
