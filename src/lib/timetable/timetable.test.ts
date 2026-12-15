import { describe, expect, it } from "vitest";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { bellTable } from "@/lib/control/engine";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import { classKey, diffTimetable, groupCode, nameKey, periodsOf, resolveTimetable } from "./resolve";
import type { RawLesson, TimetableContext, TimetableLesson } from "./types";
import { buildTimetableWorkbook, ISSUE_CODES, readTimetable, SHEET, sourceOf } from "./workbook";

const { setup } = readYearSetup(buildXlsx(controlTestSheets("2026-11-10"))); // Tuesday; weekend Thursday and Friday
if (!setup) throw new Error("The invented workbook does not read.");
const bells = bellTable(setup.bells);
const ctx: TimetableContext = {
  classes: setup.classes.map((c) => ({ code: c.code, schedule: c.schedule })),
  subjects: setup.subjects,
  teachers: setup.teachers,
  weekendDays: [5, 6],
  periods: { A: periodsOf(bells, "A"), B: periodsOf(bells, "B") },
};
const T1 = "teacher@nvs-dev.test";
const T2 = "teacher.two@nvs-dev.test";
const raw = (p: Partial<RawLesson> = {}): RawLesson => ({ classText: "5A", weekday: 2, period: 1, subjectText: "Math", teachers: ["T. Teacher"], room: "", group: "", ...p });
const resolve = (...rows: RawLesson[]) => resolveTimetable(rows, ctx);
const codes = (r: { issues: { level: string; code: string }[] }, level = "error") => r.issues.filter((i) => i.level === level).map((i) => i.code);

describe("matching names", () => {
  it("ignores case, dots, spaces and the word Grade", () => {
    expect(nameKey(" Mr.  Ali HASAN ")).toBe(nameKey("mr ali hasan"));
    expect(["Grade 5 A", "G5A", "5-A", "5a"].map(classKey)).toEqual(["5A", "5A", "5A", "5A"]);
    expect(groupCode("Biology / 1")).toBe("BIOLOGY-1");
  });
  it("finds the periods of each schedule", () => {
    expect(ctx.periods).toEqual({ A: [1, 2, 3], B: [1, 2, 3, 7] });
  });
  it("matches subjects and teachers by any of their names", () => {
    const r = resolve(raw(), raw({ period: 2, subjectText: "Mathematics", teachers: ["Test Teacher Two"] }), raw({ period: 3, subjectText: "chem", teachers: [T2] }));
    expect(r.lessons?.map((l) => [l.period, l.subjectCode, l.teachers])).toEqual([[1, "MATH", [T1]], [2, "MATH", [T2]], [3, "CHEM", [T2]]]);
  });
});

describe("checks", () => {
  it("stops on an unknown subject, a day off, a period without a bell, two subjects at once", () => {
    expect(codes(resolve(raw({ subjectText: "Alchemy" })))).toContain("unknown_subject");
    expect(codes(resolve(raw({ weekday: 5 })))).toContain("bad_day");
    expect(codes(resolve(raw({ weekday: null })))).toContain("bad_day");
    expect(codes(resolve(raw({ period: 7 })))).toContain("bad_period"); // 5A follows schedule A
    expect(codes(resolve(raw({ classText: "6A", period: 7 })))).toEqual([]);
    expect(codes(resolve(raw(), raw({ subjectText: "Biology" })))).toContain("two_lessons");
    expect(codes(resolve(raw(), raw({ subjectText: "Biology", group: "Bio" })))).toContain("class_and_group");
    expect(resolve(raw({ subjectText: "Alchemy" })).lessons).toBeNull();
  });
  it("imports a lesson of a teacher who is not known yet, without a teacher, and says so", () => {
    const r = resolve(raw({ teachers: ["New Teacher"] }));
    expect(r.lessons?.[0].teachers).toEqual([]);
    expect(codes(r, "warning")).toEqual(expect.arrayContaining(["unknown_teacher", "lessons_without_teacher"]));
  });
  it("skips classes that are not in the year, and names classes without lessons", () => {
    const r = resolve(raw(), raw({ classText: "KG1" }));
    expect(r.lessons).toHaveLength(1);
    expect(codes(r, "warning")).toContain("unknown_class");
    expect(r.issues.filter((i) => i.code === "class_without_lessons").map((i) => i.params?.class)).toEqual(["6A", "1A"]);
  });
  it("two rows of one lesson are two teachers sharing it", () => {
    expect(resolve(raw(), raw({ teachers: ["Test Teacher Two"] })).lessons).toEqual([expect.objectContaining({ teachers: [T1, T2] })]);
  });
  it("a teacher in two places at once is a clash only with two subjects", () => {
    const both = (subject: string) => codes(resolve(raw({ teachers: [T2] }), raw({ classText: "6A", subjectText: subject, teachers: [T2] })), "warning");
    expect(both("Biology")).toContain("teacher_clash");
    expect(both("Math")).not.toContain("teacher_clash");
  });
});

describe("aSc export", () => {
  const asc = (lessons: string, cards: string) =>
    new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>
<timetable ascttversion="2026.1" importtype="database">
 <!-- <card lessonid="L1" period="3" days="10000"/> -->
 <subjects options="canadd"><subject id="S1" name="Math" short="Ma"/><subject id="S2" name="Biology" short="Bi"/><subject id="S3" name="Chem" short="Ch"/></subjects>
 <teachers><teacher id="T1" firstname="T." lastname="Teacher" name="T. Teacher" short="TT"/><teacher id="T2" name="Test Teacher Two" short="T2"/></teachers>
 <classrooms><classroom id="R1" name="Room 601" short="R601"/></classrooms>
 <classes><class id="C1" name="Grade 5 A" short="5A"/><class id="C2" name="Grade 6 A" short="6A"/></classes>
 <groups><group id="G1" name="Entire class" classid="C1" entireclass="1"/><group id="G2" name="Bio &amp; lab" classid="C1" entireclass="0"/><group id="G3" name="Chem" classid="C1" entireclass="0"/></groups>
 <lessons>${lessons}</lessons><cards>${cards}</cards>
</timetable>`);
  const math = `<lesson id="L1" classids="C1" subjectid="S1" periodspercard="1" teacherids="T1" groupids="G1"/>`;

  it("reads lessons, days, double periods, rooms and groups", () => {
    const file = asc(
      `${math}<lesson id="L2" classids="C1,C2" subjectid="S1" periodspercard="2" teacherids="T1,T2" groupids="G1"/>
       <lesson id="L3" classids="C1" subjectid="S2" periodspercard="1" teacherids="T1" groupids="G2"/><lesson id="L4" classids="C1" subjectid="S3" periodspercard="1" teacherids="T2" groupids="G3"/>
       <lesson id="L5" classids="" subjectid="S1" teacherids="T1" groupids=""/>`,
      `<card lessonid="L1" classroomids="R1" period="1" weeks="1" terms="1" days="10100"/><card lessonid="L2" classroomids="" period="2" days="01000"/>
       <card lessonid="L3" period="3" days="00010"/><card lessonid="L4" period="3" days="00010"/><card lessonid="L5" period="1" days="00001"/>`,
    );
    expect(sourceOf(file)).toBe("asc");
    const r = readTimetable(file, ctx);
    expect(codes(r)).toEqual([]);
    expect(r.lessons?.map((l) => [l.classCode, l.weekday, l.period, l.group, l.subjectCode, l.teachers.length, l.room])).toEqual([
      ["5A", 0, 1, "", "MATH", 1, "R601"],
      ["5A", 1, 2, "", "MATH", 2, null],
      ["5A", 1, 3, "", "MATH", 2, null],
      ["5A", 2, 1, "", "MATH", 1, "R601"],
      ["5A", 3, 3, "BIO-LAB", "BIO", 1, null],
      ["5A", 3, 3, "CHEM", "CHEM", 1, null],
      ["6A", 1, 2, "", "MATH", 2, null],
      ["6A", 1, 3, "", "MATH", 2, null],
    ]);
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "cards_without_class", params: { count: 1 } }));
  });
  it("says so when the file is something else", () => {
    expect(codes(readTimetable(new TextEncoder().encode("<html></html>"), ctx))).toEqual(["not_a_timetable"]);
    expect(codes(readTimetable(new Uint8Array([0x50, 0x4b, 1, 2]), ctx))).toEqual(["not_a_timetable"]);
    expect(codes(readTimetable(asc(math, ""), ctx))).toEqual(["no_lessons"]);
    expect(codes(readTimetable(asc(math, ""), { ...ctx, subjects: [] }))).toEqual(["no_subjects"]);
  });
});

describe("Excel form 00-FRM-07", () => {
  const lessons: TimetableLesson[] = [
    { classCode: "5A", weekday: 0, period: 1, group: "", subjectCode: "MATH", room: "R601", teachers: [T1, T2] },
    { classCode: "5A", weekday: 2, period: 3, group: "BIO", subjectCode: "BIO", room: null, teachers: [T2] },
    { classCode: "6A", weekday: 4, period: 7, group: "", subjectCode: "CHEM", room: null, teachers: [] },
  ];
  it("reads back what the app wrote", () => {
    const file = buildTimetableWorkbook({ yearName: "2026-2027", context: ctx, lessons });
    expect(sourceOf(file)).toBe("workbook");
    const r = readTimetable(file, ctx);
    expect(codes(r)).toEqual([]);
    expect(r.lessons).toEqual(lessons);
  });
  it("an empty form has no lessons; another workbook has no Timetable sheet", () => {
    expect(codes(readTimetable(buildTimetableWorkbook({ yearName: "2026-2027", context: ctx, lessons: [] }), ctx))).toEqual(["no_lessons"]);
    const other = readTimetable(buildXlsx({ Sheet1: [["x"]] }), ctx);
    expect(other.issues).toEqual([expect.objectContaining({ code: "missing_column", params: { column: SHEET } })]);
  });
  it("gives the row of a mistake", () => {
    const file = buildXlsx({ [SHEET]: [["Class / الصف", "Day / اليوم", "Period / الحصة", "Subject / المادة", "Teacher 1 / المعلم 1"], ["5A", "Tuesday", 9, "Math", "T. Teacher"]] });
    expect(readTimetable(file, ctx).issues).toContainEqual(expect.objectContaining({ code: "bad_period", params: expect.objectContaining({ class: "5A", period: 9 }), row: expect.any(Number) }));
  });
});

describe("comparing with the timetable in use", () => {
  it("lists added, changed, removed and unchanged lessons", () => {
    const base = resolve(raw(), raw({ period: 2 }), raw({ period: 3 })).lessons!;
    const next = resolve(raw(), raw({ period: 2, room: "Lab" }), raw({ classText: "6A" })).lessons!;
    const d = diffTimetable(base, next);
    expect([d.added.length, d.changed.length, d.removed.length, d.unchanged]).toEqual([1, 1, 1, 1]);
    expect(d.changed[0].after.room).toBe("Lab");
  });
});

it("every message has a text in both languages", () => {
  for (const code of ISSUE_CODES) {
    expect((en.timetable.issueText as Record<string, string>)[code], `en ${code}`).toBeTruthy();
    expect((ar.timetable.issueText as Record<string, string>)[code], `ar ${code}`).toBeTruthy();
  }
});
