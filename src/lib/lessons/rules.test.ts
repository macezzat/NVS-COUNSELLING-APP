import { describe, expect, it } from "vitest";
import { bellTable, type DayCheck, dayPlan } from "@/lib/control/engine";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import { formatClock } from "@/lib/time/bell";
import { changedLessonMarks, checkKind, defaultMark, lessonLimits, lessonNeedsReason, lessonQuery, lessonState, lessonTimes, minutesLate, type LessonMark } from "./rules";

const { setup } = readYearSetup(buildXlsx(controlTestSheets("2026-11-10")));
if (!setup) throw new Error("The invented workbook does not read.");
const bells = bellTable(setup.bells);
const P3A = { start: 585, end: 630 }; // 9:45-10:30

describe("lesson times", () => {
  it("follow the bell schedule of the class", () => {
    expect(lessonTimes(bells, "A", 3)).toEqual(P3A);
    expect(lessonTimes(bells, "B", 3)).toEqual({ start: 555, end: 600 });
    expect(lessonTimes(bells, "A", 7)).toBeNull();
    expect(lessonTimes(bells, "B", 7)).toEqual({ start: 780, end: 825 });
    expect(lessonTimes(bells, "A", 9)).toBeNull();
  });
  it("limits come from the targets of the year", () => {
    expect(lessonLimits(setup.targets)).toEqual({ record: 10, check: 10 });
    expect(lessonLimits([])).toEqual({ record: null, check: null });
  });
});

describe("state of a lesson", () => {
  it("before it is saved", () => {
    expect([584, 585, 595, 596, 630, 631].map((now) => lessonState(P3A, 10, null, now))).toEqual(["not_started", "open", "open", "overdue", "overdue", "missed"]);
  });
  it("after it is saved: on time, late but not counted, or filled in after the end", () => {
    expect([585, 595, 596, 630, 631].map((saved) => lessonState(P3A, 10, saved, 900))).toEqual(["on_time", "on_time", "late", "late", "filled_later"]);
  });
  it("needs a reason only after the end", () => {
    expect([630, 631].map((now) => lessonNeedsReason(P3A, now))).toEqual([false, true]);
  });
});

describe("minutes late", () => {
  it("count to the tap, not to saving", () => {
    expect(minutesLate(P3A, 593, 0)).toBe(8);
    expect(minutesLate(P3A, 600, 7)).toBe(8);
  });
  it("stay between 1 minute and the length of the lesson, whatever the device sends", () => {
    expect(minutesLate(P3A, 585, 0)).toBe(1);
    expect(minutesLate(P3A, 700, 0)).toBe(45);
    expect(minutesLate(P3A, 600, 500)).toBe(1);
    expect(minutesLate(P3A, 593, Number.NaN)).toBe(8);
    expect(minutesLate(P3A, 593, -5)).toBe(8);
  });
});

describe("lesson compared with the morning register", () => {
  const morning = (status: string | null, arrivedAt: number | null = null, complete = true) => ({ status, arrivedAt, complete });
  const kinds = (m: ReturnType<typeof morning>, left = false) => (["present", "late", "absent"] as const).map((l) => checkKind(m, l, 585, left));

  it("in school but not in the lesson: missing", () => {
    expect(kinds(morning("present"))).toEqual([null, null, "missing"]);
    expect(kinds(morning(null))).toEqual([null, null, "missing"]);
  });
  it("absent or excused in the morning but in the lesson: check the register", () => {
    expect(kinds(morning("absent"))).toEqual(["register", "register", null]);
    expect(kinds(morning("excused"))).toEqual(["register", "register", null]);
  });
  it("a late arrival is missing only from lessons that start after they came", () => {
    expect(kinds(morning("late", 480))).toEqual([null, null, "missing"]);
    expect(kinds(morning("late", 585))).toEqual([null, null, "missing"]);
    expect(kinds(morning("late", 590))).toEqual([null, null, null]);
  });
  it("raises nothing before the register is complete, after leaving early or with permission", () => {
    expect(kinds(morning(null, null, false))).toEqual([null, null, null]);
    expect(kinds(morning("absent", null, false))).toEqual([null, null, null]);
    expect(kinds(morning("left_early"))).toEqual([null, null, null]);
    expect(kinds(morning("present"), true)).toEqual([null, null, null]);
  });
  it("students away in the morning start as absent", () => {
    expect(["absent", "excused", "present", "late", null].map((status) => defaultMark({ status }, false))).toEqual(["absent", "absent", "present", "present", "present"]);
    expect(defaultMark({ status: "present" }, true)).toBe("absent");
  });
});

describe("what a saved form sends", () => {
  const mark = (p: Partial<LessonMark>): LessonMark => ({ student: "s", status: "present", sinceTap: "", reason: "", oldStatus: "", oldReason: "", ...p });
  it("a new lesson: every mark, with the minutes of a late student", () => {
    expect(changedLessonMarks([mark({}), mark({ student: "a", status: "absent" }), mark({ student: "l", status: "late", sinceTap: "120", reason: "Clinic" })], P3A, 595)).toEqual([
      { student: "s", status: "present", minutes: null, reason: "" },
      { student: "a", status: "absent", minutes: null, reason: "" },
      { student: "l", status: "late", minutes: 8, reason: "Clinic" },
    ]);
  });
  it("a saved lesson: only what changed; a new reason keeps the minutes", () => {
    expect(
      changedLessonMarks(
        [
          mark({ status: "absent", oldStatus: "absent" }),
          mark({ student: "r", status: "late", oldStatus: "late", reason: "Counsellor" }),
          mark({ student: "p", status: "present", oldStatus: "late", reason: "left over" }),
          mark({ student: "x", status: "sleeping", oldStatus: "present" }),
        ],
        P3A,
        600,
      ),
    ).toEqual([
      { student: "r", status: "late", minutes: null, reason: "Counsellor" },
      { student: "p", status: "present", minutes: null, reason: "" },
    ]);
  });
  it("links carry class, period and group", () => {
    expect(lessonQuery({ class_code: "7A", period: 3, group_code: "" })).toBe("class=7A&period=3");
    expect(lessonQuery({ class_code: "7A", period: 3, group_code: "BIO-1" })).toBe("class=7A&period=3&group=BIO-1");
  });
});

describe("alerts for a student missing from a lesson (task 22)", () => {
  const DAY = "2026-11-10";
  const B6 = setup.buildings.find((b) => b.code === "B6")!;
  const check = (over: Partial<DayCheck> = {}): DayCheck => ({
    id: "x", kind: "missing", studentNo: "S00001", nameEn: "Invented", nameAr: "", classCode: "5A", period: 3, openedAt: 590, result: null, doneAt: null, ...over,
  });
  const item = (c: DayCheck, now: number, minutes: number | null = 10) =>
    dayPlan({ date: DAY, setup, building: B6, confirmations: [], absence: null, checks: [c], checkMinutes: minutes, now }).find((i) => i.kind === "check");
  const alerts = (c: DayCheck, now: number, minutes: number | null = 10) => item(c, now, minutes)?.alerts.map((a) => `${a.level}@${formatClock(a.atMinutes)}:${a.to.join("+")}`);

  it("supervisor and counsellor at once, Head of Office after 10 minutes without a result", () => {
    expect(alerts(check(), 590)).toEqual(["1@09:50:assignee+SOCIAL_COUNSELLOR"]);
    expect(alerts(check(), 599)).toHaveLength(1);
    expect(alerts(check(), 600)).toEqual(["1@09:50:assignee+SOCIAL_COUNSELLOR", "2@10:00:HEAD_SCO"]);
    expect(item(check(), Infinity)?.state).toBe("missed");
  });
  it("a result closes it, on time or late", () => {
    expect([alerts(check({ result: "clinic", doneAt: 595 }), 620), item(check({ result: "clinic", doneAt: 595 }), 620)?.state]).toEqual([[], "done_on_time"]);
    expect(item(check({ result: "skipped", doneAt: 605 }), 620)?.state).toBe("done_late");
  });
  it("not found in school: Head of Office and Principal at once", () => {
    expect(alerts(check({ result: "not_found", doneAt: 595 }), 595)).toEqual(["2@09:55:HEAD_SCO", "3@09:55:PRINCIPAL"]);
  });
  it("a register to check goes to the supervisor only", () => {
    expect(alerts(check({ kind: "register" }), 700)).toEqual(["1@09:50:assignee"]);
  });
  it("without the target in the year setup nothing goes to the Head of Office by time", () => {
    expect(alerts(check(), 700, null)).toEqual(["1@09:50:assignee+SOCIAL_COUNSELLOR"]);
  });
  it("alert keys fit the receipts table, and differ between the two kinds and the two Head of Office alerts", () => {
    const keys = [item(check(), 600)!, item(check({ kind: "register" }), 600)!, item(check({ result: "not_found", doneAt: 595 }), 600)!].flatMap((i) => i.alerts.map((a) => a.key));
    expect(keys).toEqual([`${DAY}|B6|22|S00001_P3|L1`, `${DAY}|B6|22|S00001_P3|L2`, `${DAY}|B6|22|S00001_P3R|L1`, `${DAY}|B6|22|S00001_P3|L2n`, `${DAY}|B6|22|S00001_P3|L3`]);
    for (const k of keys) expect(k).toMatch(/^\d{4}-\d{2}-\d{2}\|B[0-9]{1,2}\|[0-9]{1,2}\|([A-Z0-9_]+(:[AB])?)?\|L[1-4][a-z]?$/);
  });
});
