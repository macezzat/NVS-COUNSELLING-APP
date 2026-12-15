import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildingCodeOf, parseGrades, parseYearSetup, readYearSetup, splitBilingual, toClock, toIsoDate } from "./parse-workbook";
import { countSchoolDays, isSchoolDay } from "./school-days";
import { buildXlsx, inventedSheets, type SheetRows } from "./test-workbook";
import type { Issue } from "./types";
import { readWorkbook } from "./xlsx";

const parse = (change?: (s: Record<string, SheetRows>) => void) => {
  const sheets = inventedSheets();
  change?.(sheets);
  return readYearSetup(buildXlsx(sheets));
};
const codes = (issues: Issue[], level: Issue["level"]) => issues.filter((i) => i.level === level).map((i) => i.code);
/** Row index in an invented sheet: headings are row 4, data from row 5 (index 4). */
const row = (sheets: Record<string, SheetRows>, sheet: string, first: string) =>
  sheets[sheet].findIndex((r) => r[0] === first);

describe("cell values", () => {
  it("reads dates in Excel, ISO and dd/mm/yyyy form", () => {
    expect(toIsoDate(46250)).toBe("2026-08-16");
    expect(toIsoDate("2026-08-16")).toBe("2026-08-16");
    expect(toIsoDate("16/08/2026")).toBe("2026-08-16");
    expect(toIsoDate("31/02/2026")).toBeNull();
    expect(toIsoDate("soon")).toBeNull();
  });
  it("reads times in Excel and hh:mm form", () => {
    expect(toClock(0.302083333333333)).toBe("07:15");
    expect(toClock("6:45")).toBe("06:45");
    expect(toClock("13:00:00")).toBe("13:00");
    expect(toClock("25:00")).toBeNull();
  });
  it("splits bilingual names and building codes", () => {
    expect(splitBilingual("Winter break / عطلة الشتاء")).toEqual(["Winter break", "عطلة الشتاء"]);
    expect(splitBilingual("Period 7 starts")).toEqual(["Period 7 starts", ""]);
    expect(buildingCodeOf("Building 7")).toBe("B7");
    expect(buildingCodeOf("B 12")).toBeNull();
  });
});

describe("invented workbook", () => {
  it("imports with no errors", () => {
    const { setup, issues } = parse();
    expect(codes(issues, "error")).toEqual([]);
    expect(setup?.year).toMatchObject({ name: "2026-2027", staffReturn: "2026-08-16", weekendDays: [5, 6] });
    expect(setup?.calendar).toHaveLength(2);
    expect(setup?.bells.find((b) => b.code === "ASM_START")).toMatchObject({ timeA: "07:15", timeB: "07:15" });
    expect(setup?.bells.find((b) => b.code === "P7_START")).toMatchObject({ timeA: null, timeB: "13:00" });
    expect(setup?.buildings.map((b) => [b.code, b.schedule])).toEqual([["B6", "A+B"], ["B7", "A"]]);
    expect(setup?.classes.map((c) => c.code)).toEqual(["5A", "6A", "1A"]);
    expect(setup?.targets.find((t) => t.code === "COUNSELLOR_MIN")?.valueNumber).toBe(15);
    expect(setup?.targets.find((t) => t.code === "ABS_MILESTONES")).toMatchObject({ valueText: "3, 5, 7", valueNumber: null });
    expect(setup?.routine.map((r) => [r.order, r.eventCode, r.offsetMinutes])).toContainEqual([3, "P7_START", -5]);
  });

  it("collects role holders from Roles and Buildings, emails in lower case, '(acting)' removed", () => {
    const { setup, issues } = parse();
    expect(setup?.holders).toEqual([
      { roleCode: "HEAD_SCO", buildingCode: null, name: "Test Head of Office", email: "head.office@nvs-dev.test" },
      { roleCode: "ATT_CHECKER", buildingCode: null, name: "Test Checker", email: "checker@nvs-dev.test" },
      { roleCode: "BUS_COLLECTOR", buildingCode: null, name: "Test Bus Collector", email: "bus.collector@nvs-dev.test" },
      { roleCode: "NURSE", buildingCode: null, name: "Test Nurse", email: "nurse@nvs-dev.test" },
      { roleCode: "BUILDING_SUPERVISOR", buildingCode: "B6", name: "Ms. Test Six", email: "supervisor.b6@nvs-dev.test" },
      { roleCode: "BUILDING_SUPERVISOR", buildingCode: "B7", name: "Ms. Test Seven", email: "supervisor.b7@nvs-dev.test" },
      { roleCode: "SOCIAL_COUNSELLOR", buildingCode: "B7", name: "Ms. Test Counsellor", email: "counsellor.b7@nvs-dev.test" },
      { roleCode: "VICE_PRINCIPAL", buildingCode: null, name: "Test Vice Principal", email: "vice.principal@nvs-dev.test" },
      { roleCode: "HOD", buildingCode: null, name: "Test Head of Mathematics", email: "hod.math@nvs-dev.test" },
      { roleCode: "TEACHER", buildingCode: null, name: "Test Teacher", email: "teacher@nvs-dev.test" },
      { roleCode: "TEACHER", buildingCode: null, name: "Test Teacher Two", email: "teacher.two@nvs-dev.test" },
    ]);
    // HR head has no email: listed, not imported.
    expect(issues).toContainEqual(expect.objectContaining({ level: "warning", code: "no_email", params: { role: "HR_HEAD", name: "Test HR Head" } }));
  });

  it("warns when the workbook's school days differ from the app's count, not when they agree", () => {
    const { issues, setup } = parse();
    const counted = countSchoolDays(setup!.year.firstDay, setup!.year.lastDay, [5, 6], setup!.calendar);
    expect(issues).toContainEqual(expect.objectContaining({ code: "school_days_differ", params: { workbook: 190, counted } }));
    const again = parse((s) => (s.Year[row(s, "Year", "SCHOOL_DAYS")][2] = counted));
    expect(codes(again.issues, "warning")).not.toContain("school_days_differ");
  });
});

describe("errors that stop the import", () => {
  it("dates out of order", () => {
    const r = parse((s) => (s.Year[row(s, "Year", "T1_END")][2] = "2027-03-01"));
    expect(r.setup).toBeNull();
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "date_order", params: { first: "T1_END", second: "T2_START" } }));
  });
  it("a missing sheet or heading", () => {
    expect(codes(parse((s) => delete s.Classes).issues, "error")).toContain("missing_sheet");
    const r = parse((s) => (s.Roles[3][3] = "Mail"));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "missing_heading", params: { heading: "Email" } }));
  });
  it("a class whose schedule does not fit its building; A+B buildings take both", () => {
    const r = parse((s) => (s.Classes[row(s, "Classes", "1A")][4] = "B"));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "class_schedule_mismatch", params: expect.objectContaining({ class: "1A" }) }));
    expect(codes(parse().issues, "error")).not.toContain("class_schedule_mismatch");
  });
  it("a class in an unknown building", () => {
    expect(codes(parse((s) => (s.Classes[row(s, "Classes", "1A")][2] = "Building 9")).issues, "error")).toContain("unknown_building");
  });
  it("an unknown role code and a bad email", () => {
    const r = parse((s) => {
      s.Roles[row(s, "Roles", "ATT_CHECKER")][0] = "GATEKEEPER";
      s.Roles[row(s, "Roles", "HEAD_SCO")][3] = "not-an-email";
    });
    expect(codes(r.issues, "error")).toEqual(expect.arrayContaining(["unknown_role", "bad_email"]));
  });
  it("a target that must be a number", () => {
    const r = parse((s) => (s["Targets and Rules"][row(s, "Targets and Rules", "LATE_REPEAT")][2] = "three"));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "target_not_number", params: { code: "LATE_REPEAT", value: "three" } }));
  });
  it("a routine step tied to an unknown bell event", () => {
    const r = parse((s) => (s["Routine - Supervisors"][row(s, "Routine - Supervisors", "Morning assembly")][2] = "ASM_BEGIN"));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "routine_unknown_event", params: { code: "ASM_BEGIN" } }));
  });
  it("a duplicate bell code and a bad time", () => {
    const r = parse((s) => {
      s["Bell Schedules"].push(["DAY_START", "Again", "06:50", "06:50"]);
      s["Bell Schedules"][row(s, "Bell Schedules", "ASM_START")][3] = "7.15 am";
    });
    expect(codes(r.issues, "error")).toEqual(expect.arrayContaining(["duplicate_code", "bad_time"]));
  });
  it("a file that is not a workbook", () => {
    expect(readYearSetup(new TextEncoder().encode("hello")).issues).toEqual([{ level: "error", sheet: "", code: "not_xlsx" }]);
  });
});

describe("warnings that do not stop the import", () => {
  it("overlapping holidays", () => {
    const r = parse((s) => s.Calendar.push(["2026-12-16", "2026-12-17", "National Day / العيد الوطني", "Public holiday", null]));
    expect(r.setup).not.toBeNull();
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "calendar_overlap", params: { name: "National Day", other: "Winter break" } }));
  });
  it("a routine step on an event missing from a schedule it applies to (P7 has no Schedule A time)", () => {
    const r = parse((s) => (s["Routine - Supervisors"][row(s, "Routine - Supervisors", "Change of period 6 to 7")][5] = "All"));
    expect(r.setup).not.toBeNull();
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "routine_no_time", params: { code: "P7_START", schedule: "A" } }));
    expect(codes(parse().issues, "warning")).not.toContain("routine_no_time");
  });
  it("a building class count that differs from the Classes sheet", () => {
    const r = parse((s) => (s.Buildings[row(s, "Buildings", "Building 7")][7] = 4));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "class_count_differ", params: { building: "Building 7", workbook: 4, counted: 1 } }));
  });
  it("an unknown target code and a missing one", () => {
    const r = parse((s) => (s["Targets and Rules"][row(s, "Targets and Rules", "SURVEY_MIN")][0] = "SURVEY_MAX"));
    expect(codes(r.issues, "warning")).toEqual(expect.arrayContaining(["unknown_target", "missing_target"]));
  });
  it("supervisors without an email column (workbook v0.1)", () => {
    const r = parse((s) => {
      delete s["Duty Schedules"];
      s.Buildings.forEach((cells) => cells.splice(8));
    });
    expect(r.setup?.holders.filter((h) => h.roleCode === "BUILDING_SUPERVISOR")).toEqual([]);
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "no_email", params: { role: "BUILDING_SUPERVISOR B7", name: "Ms. Test Seven" } }));
  });
});

describe("school days", () => {
  const calendar = [{ from: "2026-12-13", to: "2026-12-17", nameEn: "", nameAr: "", kind: "School holiday", noSchool: true }];
  it("skips weekends and holidays; early dismissal days still count", () => {
    expect(isSchoolDay("2026-12-11", [5, 6], [])).toBe(false); // Friday
    expect(isSchoolDay("2026-12-14", [5, 6], calendar)).toBe(false);
    expect(isSchoolDay("2026-12-20", [5, 6], [{ ...calendar[0], noSchool: false }])).toBe(true);
    expect(countSchoolDays("2026-12-13", "2026-12-24", [5, 6], calendar)).toBe(5);
  });
  it("counts overlapping holidays once", () => {
    const overlap = [...calendar, { ...calendar[0], from: "2026-12-16", to: "2026-12-20" }];
    expect(countSchoolDays("2026-12-13", "2026-12-24", [5, 6], overlap)).toBe(4);
  });
});

describe("Duty Schedules sheet (v0.3)", () => {
  it("reads the late-arrival gate duty by weekday, in English or Arabic day names", () => {
    const { setup, issues } = parse((s) => (s["Duty Schedules"][4][1] = "الأحد"));
    expect(codes(issues, "error")).toEqual([]);
    expect(setup?.duties).toHaveLength(5);
    expect(setup?.duties[0]).toEqual({ duty: "LATE_GATE", weekday: 0, name: "Ms. Test Counsellor", email: "counsellor.b7@nvs-dev.test" });
    expect(codes(issues, "warning")).not.toContain("duty_day_empty");
  });
  it("is optional: an older workbook imports with a warning and no rota", () => {
    const { setup, issues } = parse((s) => delete s["Duty Schedules"]);
    expect(setup?.duties).toEqual([]);
    expect(codes(issues, "warning")).toContain("no_duty_sheet");
    expect(codes(issues, "error")).toEqual([]);
  });
  it("refuses unknown duties, weekend days and people without a role in the workbook", () => {
    const r = parse((s) => {
      s["Duty Schedules"][4][0] = "LUNCH";
      s["Duty Schedules"][5][1] = "Friday";
      s["Duty Schedules"][6][3] = "stranger@nvs-dev.test";
    });
    expect(codes(r.issues, "error")).toEqual(["duty_unknown", "duty_bad_day", "duty_unknown_person"]);
    expect(r.setup).toBeNull();
  });
  it("warns about a school day with nobody on gate duty", () => {
    const r = parse((s) => s["Duty Schedules"].splice(8, 1));
    expect(r.issues).toContainEqual(expect.objectContaining({ code: "duty_day_empty", params: { day: "Thursday" } }));
  });
});

describe("the real Annual Setup Workbook (structure only)", () => {
  for (const version of ["v0.1", "v0.2", "v0.3", "v0.4"]) {
    it(`${version} reads with no errors and 180 school days`, () => {
      const bytes = new Uint8Array(readFileSync(`docs/spec/workflow/00-FRM-03 NVS Annual Setup Workbook 2026-27 ${version}.xlsx`));
      const data = readWorkbook(bytes);
      const { setup, issues } = parseYearSetup(data);
      expect(codes(issues, "error")).toEqual([]);
      expect(codes(issues, "warning")).not.toContain("school_days_differ");
      expect(setup?.year.schoolDays).toBe(180);
      expect(setup?.buildings).toHaveLength(6);
      expect(setup?.classes).toHaveLength(32);
      // v0.4 adds the follow-up limits (step 7); an older copy still reads, with a warning.
      expect(issues.some((i) => i.code === "missing_target" && i.params?.code === "ABS_EXCUSED")).toBe(version !== "v0.4");
    });
  }
});

describe("departments, teachers and subjects (v0.5)", () => {
  const D = "Departments";
  const T = "Teachers";
  const S = "Subjects";

  it("reads grades of a head of department", () => {
    expect([null, "All", "Grades 5-8, 10", "1; 3", "8-5", "13", "upper"].map(parseGrades)).toEqual([[], [], [5, 6, 7, 8, 10], [1, 3], null, null, null]);
  });
  it("reads the three sheets", () => {
    const { setup, issues } = parse();
    expect(setup?.departments[0]).toEqual({
      code: "MATH", nameEn: "Mathematics", nameAr: "الرياضيات", seniorName: "Test Vice Principal", seniorEmail: "vice.principal@nvs-dev.test",
      heads: [{ name: "Test Head of Mathematics", email: "hod.math@nvs-dev.test", grades: [] }],
    });
    expect(setup?.teachers[1]).toMatchObject({ email: "teacher.two@nvs-dev.test", departments: ["SCI", "MATH"], timetableName: "" });
    expect(setup?.subjects[0]).toMatchObject({ code: "MATH", departmentCode: "MATH", timetableNames: ["Math", "Maths"] });
    expect(issues).toContainEqual(expect.objectContaining({ level: "warning", code: "no_department_head", params: { code: "SCI" } }));
  });
  it("takes several heads of one department, each with their grades", () => {
    const { setup } = parse((s) => {
      s[D].push(["SCI", null, "Test Science One", "sci.one@nvs-dev.test", "1-5", null, null], ["SCI", null, "Test Science Two", "sci.two@nvs-dev.test", "6-12", null, null]);
    });
    expect(setup?.departments.find((d) => d.code === "SCI")?.heads.map((h) => h.grades.length)).toEqual([5, 7]);
  });
  it("older workbooks still import, with a warning", () => {
    const { setup, issues } = parse((s) => [D, T, S].forEach((n) => delete s[n]));
    expect(setup).toMatchObject({ departments: [], teachers: [], subjects: [] });
    expect(codes(issues, "warning")).toContain("no_department_sheets");
  });
  it("stops on an unknown department, a subject name used twice, two senior leaders and grades it cannot read", () => {
    const r = parse((s) => {
      s[T][row(s, T, "Test Teacher")][3] = "ART";
      s[S][row(s, S, "BIO")][3] = "Maths";
      s[D].push(["MATH", null, "Test Other", "other@nvs-dev.test", "upper", "Test Other Senior", "senior.two@nvs-dev.test"]);
    });
    expect(r.setup).toBeNull();
    expect(codes(r.issues, "error")).toEqual(expect.arrayContaining(["unknown_department", "subject_name_twice", "two_seniors", "bad_grades"]));
  });
});
