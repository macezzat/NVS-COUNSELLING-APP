import { describe, expect, it } from "vitest";
import { countedLessons, deductedLates, deductionState, issuerOf, nextLevel, reachedLimit, subjectAbsence, subjectLimits, totalMarks, warningState, weekEnd, weekStart } from "./follow-up";

describe("school week", () => {
  it("runs from the day after the weekend; a weekend day belongs to the week before it", () => {
    for (const d of ["2026-12-13", "2026-12-15", "2026-12-17", "2026-12-18", "2026-12-19"]) expect(weekStart(d, [5, 6])).toBe("2026-12-13");
    expect(weekStart("2026-12-20", [5, 6])).toBe("2026-12-20");
    expect(weekEnd("2026-12-13")).toBe("2026-12-19");
  });
  it("follows the weekend in the year setup", () => {
    expect(weekStart("2026-12-16", [0, 6])).toBe("2026-12-14");
    expect(weekStart("2026-12-16", [])).toBe("2026-12-13");
  });
});

describe("warnings", () => {
  const m = (date: string, period: number, excused = false) => ({ date, period, excused });
  it("counts each lesson once and leaves out days of absence", () => {
    expect(countedLessons([m("2026-12-13", 1), m("2026-12-13", 1), m("2026-12-14", 1)])).toBe(2);
    expect(countedLessons([m("2026-12-13", 1), m("2026-12-13", 2), m("2026-12-14", 1, true)])).toBe(2);
  });
  it("goes up one level a time and stays with HR after level 4", () => {
    expect([0, 1, 2, 3, 4, 9].map(nextLevel)).toEqual([1, 2, 3, 4, 4, 4]);
  });
  it("is issued by the post of its level, or the next one up", () => {
    const all = { HOD: true, VICE_PRINCIPAL: true, PRINCIPAL: true, HR_HEAD: true };
    expect([1, 2, 3, 4].map((l) => issuerOf(l, { isHead: false }, all))).toEqual(["HOD", "VICE_PRINCIPAL", "PRINCIPAL", "HR_HEAD"]);
    expect(issuerOf(1, { isHead: true }, all)).toBe("VICE_PRINCIPAL");
    expect(issuerOf(1, { isHead: false }, { ...all, HOD: false })).toBe("VICE_PRINCIPAL");
    expect(issuerOf(2, { isHead: false }, { ...all, VICE_PRINCIPAL: false })).toBe("PRINCIPAL");
  });
  it("shows who has to act", () => {
    const w = (level: number, over: object = {}) => warningState({ level, reply: null, outcome: null, hr_text: null, cancelled_at: null, ...over });
    expect([w(1), w(2), w(3), w(4)]).toEqual(["waiting_reply", "waiting_reply", "waiting_issuer", "waiting_hr"]);
    expect(w(1, { reply: "x" })).toBe("waiting_issuer");
    expect(w(1, { reply: "x", outcome: "reviewed" })).toBe("done");
    expect(w(3, { outcome: "written_warning" })).toBe("done");
    expect(w(3, { outcome: "hr_referral" })).toBe("waiting_hr");
    expect(w(3, { outcome: "hr_referral", hr_text: "x" })).toBe("done");
    expect(w(4, { hr_text: "x" })).toBe("done");
    expect(w(2, { cancelled_at: "2026-12-17" })).toBe("cancelled");
  });
});

describe("absence per subject", () => {
  const a = (over: object) => subjectAbsence({ morning: null, lesson: null, result: null, left: false, ...over });
  it("counts a day's absence for each lesson, recorded or not", () => {
    expect(a({ morning: "absent" })).toBe("unexcused");
    expect(a({ morning: "excused" })).toBe("excused");
    expect(a({ morning: "absent", lesson: "present" })).toBe("unexcused"); // the morning register is official
    expect(a({})).toBeNull();
  });
  it("counts a lesson missed while in school, but not the clinic, the counsellor or an activity", () => {
    expect(a({ lesson: "absent" })).toBe("unexcused");
    expect(a({ lesson: "absent", morning: "late" })).toBe("unexcused");
    for (const result of ["skipped", "not_found"]) expect(a({ lesson: "absent", result })).toBe("unexcused");
    for (const result of ["in_class", "clinic", "counsellor", "activity"]) expect(a({ lesson: "absent", result })).toBeNull();
    expect(a({ lesson: "absent", left: true })).toBe("excused");
    expect(a({ lesson: "absent", morning: "left_early" })).toBe("excused");
    expect(a({ lesson: "late" })).toBeNull();
  });
  it("uses the limits for 1-2 or for 3 and more lessons a week", () => {
    const targets = [["SUBJ_ABS_LOW", "3, 5, 7"], ["SUBJ_ABS_HIGH", "6, 9, 14"], ["SUBJ_EXC_LOW", "4, 7, 11"], ["SUBJ_EXC_HIGH", "8, 14, 21"]].map(([code, valueText]) => ({ code, valueText }));
    expect(subjectLimits(targets, 2)).toEqual({ unexcused: [3, 5, 7], excused: [4, 7, 11] });
    expect(subjectLimits(targets, 3)).toEqual({ unexcused: [6, 9, 14], excused: [8, 14, 21] });
    expect(subjectLimits([], 3)).toEqual({ unexcused: [], excused: [] });
    expect([2, 3, 5, 6, 7, 20].map((n) => reachedLimit(n, [3, 5, 7]))).toEqual([0, 1, 2, 2, 3, 3]);
  });
});

describe("lateness marks", () => {
  it("starts with the third unexcused lateness, itself included", () => {
    expect(deductedLates(2, 3)).toEqual([]);
    expect(deductedLates(3, 3)).toEqual([3]);
    expect(deductedLates(5, 3)).toEqual([3, 4, 5]);
  });
  it("counts only after both approvals", () => {
    const d = (head_ok: boolean | null, senior_ok: boolean | null) => ({ head_ok, senior_ok, marks: 0.25 });
    expect(deductionState(d(true, null))).toBe("waiting");
    expect(deductionState(d(true, true))).toBe("approved");
    expect(deductionState(d(false, null))).toBe("rejected");
    expect(deductionState(d(true, false))).toBe("rejected");
    expect(totalMarks([d(true, true), d(true, true), d(true, null), d(false, true)])).toBe(0.5);
  });
});
