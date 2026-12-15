import { describe, expect, it } from "vitest";
import { dayPlan, type DayInput } from "@/lib/control/engine";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import { formatClock } from "@/lib/time/bell";
import { attendanceConfirmations, changedMarks, changeNeedsReason, countStatuses, isLate, rates, registerPhase, sniffDocument, type BuildingProgress } from "./rules";

const DAY = "2026-11-10";
const { setup } = readYearSetup(buildXlsx(controlTestSheets(DAY)));
const bells = Object.fromEntries(setup!.bells.map((b) => [b.code, { A: b.timeA ?? undefined, B: b.timeB ?? undefined }]));
const at = (h: number, m: number) => h * 60 + m;

describe("register phases (7:30 open, 8:00 deadline)", () => {
  it("follows the bell times of the day", () => {
    expect(registerPhase(DAY, DAY, at(7, 29), bells, "A")).toBe("not_open");
    expect(registerPhase(DAY, DAY, at(7, 30), bells, "A")).toBe("open");
    expect(registerPhase(DAY, DAY, at(8, 0), bells, "A")).toBe("open");
    expect(registerPhase(DAY, DAY, at(8, 1), bells, "A")).toBe("after_deadline");
    expect(registerPhase("2026-11-09", DAY, at(8, 1), bells, "A")).toBe("past");
    expect(registerPhase("2026-11-11", DAY, at(8, 1), bells, "A")).toBe("future");
  });
  it("asks for a reason for changes after 8:00 and for every past-day correction", () => {
    expect(changeNeedsReason("open", true)).toBe(false);
    expect(changeNeedsReason("after_deadline", false)).toBe(false); // first taken late: the task counts as late
    expect(changeNeedsReason("after_deadline", true)).toBe(true);
    expect(changeNeedsReason("past", false)).toBe(true);
  });
});

describe("late arrivals", () => {
  it("is late only after the start of assembly (7:15)", () => {
    expect(isLate(at(7, 15), bells, "A")).toBe(false);
    expect(isLate(at(7, 16), bells, "B")).toBe(true);
  });
});

describe("counts and rates", () => {
  it("counts students without an entry as present", () => {
    const c = countStatuses(20, [{ status: "absent" }, { status: "excused" }, { status: "late" }, { status: "present" }]);
    expect(c).toEqual({ present: 17, absent: 1, excused: 1, late: 1, left_early: 0, total: 20 });
    expect(rates(c)).toEqual({ absence: 0.1, late: 0.05 });
    expect(rates(countStatuses(0, []))).toEqual({ absence: null, late: null });
  });
});

describe("tasks 20 and 22 in the control engine", () => {
  const B6 = { code: "B6", schedule: "A+B" as const, hasBus: true };
  const B7 = { code: "B7", schedule: "A" as const, hasBus: false };
  const progress = (over: Partial<BuildingProgress> = {}): BuildingProgress => ({
    building_code: "B6", classes: 2, completed: 0, last_completed_at: null, bus_students: 2, bus_completed_at: null, bus_confirmed_at: null, ...over,
  });
  const minutes = (iso: string) => at(Number(iso.slice(11, 13)), Number(iso.slice(14, 16)));
  const plan = (now: number, p: BuildingProgress, over: Partial<DayInput> = {}) =>
    dayPlan({ date: DAY, setup: setup!, building: B6, confirmations: attendanceConfirmations(p, minutes), absence: null, now, ...over });
  const task = (items: ReturnType<typeof plan>, no: number) => items.find((i) => i.taskNo === no);
  const alertTimes = (items: ReturnType<typeof plan>, no: number) =>
    task(items, no)!.alerts.map((a) => `${formatClock(a.atMinutes)} ${a.key.split("|").at(-1)} ${a.to.join("+")}`);

  it("is done when the bus check and the last class are completed", () => {
    const done = progress({ completed: 2, last_completed_at: "2026-11-10T07:58:00", bus_completed_at: "2026-11-10T07:44:00" });
    const items = plan(at(9, 0), done);
    expect(task(items, 20)?.state).toBe("done_on_time");
    expect(task(items, 22)?.state).toBe("done_on_time");
    const late = plan(at(9, 0), progress({ completed: 2, last_completed_at: "2026-11-10T08:10:00", bus_completed_at: "2026-11-10T07:50:00" }));
    expect(task(late, 20)?.state).toBe("done_late");
    expect(task(late, 22)?.state).toBe("done_late");
  });

  it("is not done while one class is open, and Missed at 3:30 pm", () => {
    const one = progress({ completed: 1, last_completed_at: "2026-11-10T07:50:00" });
    expect(attendanceConfirmations(one, minutes)).toEqual([]);
    expect(task(plan(at(8, 30), one), 22)?.state).toBe("due");
    expect(task(plan(at(15, 30), one), 22)?.state).toBe("missed");
    expect(task(plan(at(15, 30), one), 20)?.state).toBe("missed");
  });

  it("is not done by a register completed on a later day", () => {
    const later = progress({ completed: 2, last_completed_at: "2026-11-11T07:50:00" });
    expect(attendanceConfirmations(later, (iso) => (iso.startsWith(DAY) ? minutes(iso) : null))).toEqual([]);
  });

  it("raises the matrix alerts at the matrix times", () => {
    const items = plan(at(8, 20), progress());
    expect(alertTimes(items, 20)).toEqual(["07:40 L1 assignee", "07:45 L2 BUS_COLLECTOR+HEAD_SCO", "07:55 L3 PRINCIPAL"]);
    expect(alertTimes(items, 22)).toEqual(["07:55 L1 assignee", "08:00 L1b assignee+ATT_CHECKER", "08:15 L2 HEAD_SCO"]);
    expect(task(plan(at(7, 39), progress()), 20)!.alerts).toEqual([]);
  });

  it("is Excused, with no alerts, when the supervisor is absent without cover", () => {
    const items = plan(at(8, 20), progress(), { absence: { supervisorAbsent: true, coverAssignedAt: null } });
    for (const no of [20, 22]) expect(task(items, no)).toMatchObject({ state: "excused", alerts: [] });
  });

  it("has no task 20 in a building without bus students", () => {
    const items = plan(at(8, 20), progress(), { building: B7 });
    expect(task(items, 20)).toBeUndefined();
    expect(task(items, 22)).toBeDefined();
  });
});

describe("what a register form sends", () => {
  const m = (status: string, oldStatus: string, reason = "", oldReason = "") => ({ student: `${status}-${oldStatus}`, status, oldStatus, reason, oldReason });
  it("sends only changes, never Late or Left early", () => {
    const marks = [m("present", ""), m("absent", ""), m("present", "absent"), m("absent", "absent"), m("late", "late"), m("excused", "excused", "new", "old")];
    expect(changedMarks(marks).map((x) => x.student)).toEqual(["absent-", "present-absent", "excused-excused"]);
    expect(changedMarks(marks, true).map((x) => x.student)).toContain("present-");
  });
});

describe("document files", () => {
  it("knows PDF, JPG and PNG by their content", () => {
    expect(sniffDocument(new TextEncoder().encode("%PDF-1.4"))).toBe("application/pdf");
    expect(sniffDocument(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffDocument(new TextEncoder().encode("<html>"))).toBeNull();
  });
});
