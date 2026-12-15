import { describe, expect, it } from "vitest";
import en from "@/i18n/dictionaries/en.json";
import ar from "@/i18n/dictionaries/ar.json";
import { writeWorkbook, type WriteValue } from "@/lib/setup/xlsx-write";
import { diffStudents, hasStudentChanges } from "./diff";
import { ROUTE_COLUMNS, SHEET, STUDENT_COLUMNS } from "./layout";
import { readStudentImport } from "./parse";
import { formatPhone, looksLikeIdNumber, normalisePhone } from "./phone";
import { TEST_ROUTES, testStudents } from "./test-students";
import type { CheckContext, StudentRow } from "./types";
import { buildStudentWorkbook, studentRowCells } from "./workbook";

const ctx = (existing: StudentRow[] = []): CheckContext => ({
  classes: new Map([
    ["1A", { buildingCode: "B7", students: 3 }],
    ["5A", { buildingCode: "B6", students: 2 }],
    ["6A", { buildingCode: "B6", students: 1 }],
  ]),
  buildings: new Map([
    ["B6", { hasBus: true }],
    ["B7", { hasBus: false }],
  ]),
  existing: new Map(existing.map((s) => [s.no!, s])),
  knownNumbers: new Set(existing.map((s) => s.no!)),
});

/** A workbook with the given student rows (cells) and the test routes. */
function book(rows: WriteValue[][], routes: WriteValue[][] = TEST_ROUTES.map((r) => [r.code, r.nameEn, r.nameAr, r.notes])) {
  const titled = (headings: readonly { heading: string }[], data: WriteValue[][]) => [["Title"], ["Note"], [], headings.map((h) => h.heading), ...data];
  return writeWorkbook([
    { name: SHEET.students, rows: titled(STUDENT_COLUMNS, rows) },
    { name: SHEET.routes, rows: titled(ROUTE_COLUMNS, routes) },
  ]);
}
const goodRows = () => testStudents().map(studentRowCells);
const codes = (r: ReturnType<typeof readStudentImport>, level: "error" | "warning") =>
  r.issues.filter((i) => i.level === level).map((i) => i.code);

/** Gives the test students numbers, as the app would after a first import. */
const numbered = () => testStudents().map((s, i) => ({ ...s, no: `S${String(i + 1).padStart(5, "0")}` }));

describe("phone numbers and ID numbers", () => {
  it("normalises Bahrain and international numbers", () => {
    expect(normalisePhone("3600 0001")).toBe("+97336000001");
    expect(normalisePhone("+973 3600-0001")).toBe("+97336000001");
    expect(normalisePhone("00973 36000001")).toBe("+97336000001");
    expect(normalisePhone("+44 20 7946 0000")).toBe("+442079460000");
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("+973 1234")).toBeNull();
    expect(formatPhone("+97336000001")).toBe("+973 3600 0001");
  });
  it("spots what looks like a CPR number", () => {
    expect(looksLikeIdNumber("123456789")).toBe(true);
    expect(looksLikeIdNumber("123-456-789")).toBe(true);
    expect(looksLikeIdNumber(123456789)).toBe(true);
    expect(looksLikeIdNumber("+97336000001")).toBe(false);
    expect(looksLikeIdNumber("36000001")).toBe(false);
    expect(looksLikeIdNumber("2026-12-15")).toBe(false);
    expect(looksLikeIdNumber("S00001")).toBe(false);
  });
});

describe("reading the import workbook", () => {
  it("reads the invented students with no errors, in English and Arabic", () => {
    const r = readStudentImport(book(goodRows()), ctx());
    expect(codes(r, "error")).toEqual([]);
    expect(r.data?.students).toHaveLength(6);
    const delta = r.data!.students.find((s) => s.nameEn === "Test Pupil Delta")!;
    expect(delta).toMatchObject({ no: null, nameAr: "طالب تجريبي دال", classCode: "5A", bus: true, routeCode: "R1", status: "enrolled" });
    expect(delta.guardians).toEqual([{ name: "Test Parent Gamma", relation: "Father", phone: "+97330000004", mayCollect: true }]);
    expect(r.data?.routes.map((x) => x.code)).toEqual(["R1", "R2"]);
  });

  it("skips blank rows and reads typed values in either language", () => {
    const rows = goodRows();
    rows.splice(2, 0, [], [null, " "]);
    rows[0][4] = "لا";
    rows[0][6] = "Left";
    rows[0][7] = 46371; // an Excel date: 2026-12-15
    rows[0][9] = "الأب";
    const r = readStudentImport(book(rows), ctx());
    expect(codes(r, "error")).toEqual([]);
    expect(r.data!.students).toHaveLength(6);
    expect(r.data!.students[0]).toMatchObject({ status: "left", leftOn: "2026-12-15", bus: false });
    expect(r.data!.students[0].guardians[0].relation).toBe("Father");
  });

  it("refuses a file that is not a workbook, or has no Students sheet", () => {
    expect(codes(readStudentImport(new TextEncoder().encode("nope"), ctx()), "error")).toEqual(["not_a_workbook"]);
    const noSheet = writeWorkbook([{ name: "Other", rows: [] }]);
    expect(codes(readStudentImport(noSheet, ctx()), "error")).toContain("missing_sheet");
  });

  it("finds every error in a row", () => {
    const cases: [number, WriteValue, string][] = [
      [0, "X1", "number_invalid"],
      [0, "S99999", "number_unknown"],
      [1, null, "name_en_missing"],
      [2, null, "name_ar_missing"],
      [3, "9Z", "class_unknown"],
      [3, null, "class_missing"],
      [4, "Maybe", "yes_no_invalid"],
      [5, "R9", "route_unknown"],
      [6, "Gone", "status_invalid"],
      [7, "31/02/2027", "date_invalid"],
      [9, "Uncle", "relation_invalid"],
      [10, "12345", "phone_invalid"],
      [10, null, "phone_missing"],
      [8, null, "guardian_name_missing"],
      [1, "Name 123456789", "id_number"],
    ];
    for (const [col, value, code] of cases) {
      const rows = goodRows();
      rows[0][col] = value;
      const r = readStudentImport(book(rows), ctx());
      expect(codes(r, "error"), code).toContain(code);
      expect(r.data, code).toBeNull();
    }
  });

  it("needs a route for a bus student and a date for a leaver", () => {
    const rows = goodRows();
    rows[3][5] = null;
    rows[0][6] = "Left / غادر";
    const r = readStudentImport(book(rows), ctx());
    expect(codes(r, "error")).toEqual(expect.arrayContaining(["bus_without_route", "left_without_date"]));
  });

  it("refuses the same number twice and bad route codes", () => {
    const existing = numbered();
    const rows = existing.map(studentRowCells);
    rows[1][0] = rows[0][0];
    const r = readStudentImport(book(rows, [["r 1", "Bad", "سيئ", null], ["R1", "One", "واحد", null], ["R1", "Again", null, null]]), ctx(existing));
    expect(codes(r, "error")).toEqual(expect.arrayContaining(["number_duplicate", "route_code_invalid", "route_duplicate", "route_name_missing"]));
  });

  it("gives warnings that do not stop the import", () => {
    const rows = goodRows();
    rows[0][4] = "Yes / نعم"; // bus student in Building 7 (no bus students)
    rows[0][5] = "R1";
    rows[1][11] = "No / لا"; // Beta's only guardian may not collect
    rows[2][8] = rows[2][9] = rows[2][10] = rows[2][11] = null; // Gamma: no guardian
    rows.push([...rows[5]]); // Zeta twice: possible duplicate, and 6A has 2 not 1
    const r = readStudentImport(book(rows, [...TEST_ROUTES.map((x) => [x.code, x.nameEn, x.nameAr, x.notes]), ["R3", "Three", "ثلاثة", null]]), ctx());
    expect(codes(r, "error")).toEqual([]);
    expect(r.data).not.toBeNull();
    expect(codes(r, "warning").sort()).toEqual(
      ["bus_in_no_bus_building", "class_count_differs", "no_guardian", "no_guardian_may_collect", "possible_duplicate", "route_unused"].sort(),
    );
  });

  it("warns when a new row repeats a student already in the app, or an enrolled student is missing", () => {
    const existing = numbered();
    const rows = existing.slice(1).map(studentRowCells);
    rows.push(studentRowCells({ ...existing[1], no: null }));
    const r = readStudentImport(book(rows), ctx(existing));
    expect(codes(r, "warning")).toEqual(expect.arrayContaining(["already_in_app", "missing_from_file"]));
  });

  it("has an English and Arabic message for every issue code", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/students/parse.ts", "utf8");
    const used = new Set([
      ...[...source.matchAll(/(?:push|err)\((?:"(?:error|warning)",\s*(?:[\w.]+|""),\s*)?"(\w+)"/g)].map((m) => m[1]).filter((c) => c !== "error" && c !== "warning"),
      ...[...source.matchAll(/code: "(\w+)"/g)].map((m) => m[1]).filter((c) => c !== "error" && c !== "warning"),
    ]);
    expect(used.size).toBeGreaterThan(30);
    for (const code of used) {
      expect((en.students.issueText as Record<string, string>)[code], `en ${code}`).toBeTruthy();
      expect((ar.students.issueText as Record<string, string>)[code], `ar ${code}`).toBeTruthy();
    }
  });
});

describe("downloaded workbook", () => {
  it("reads back the current list with no errors and no changes", () => {
    const existing = numbered();
    existing[0] = { ...existing[0], status: "left", leftOn: "2026-12-01" };
    const bytes = buildStudentWorkbook({ yearName: "2026-2027", classes: ["5A", "1A", "6A"], routes: TEST_ROUTES, students: existing });
    const r = readStudentImport(bytes, ctx(existing));
    expect(codes(r, "error")).toEqual([]);
    expect(r.data!.students.map(({ row, ...s }) => (void row, s))).toEqual(existing);
    const d = diffStudents(new Map(existing.map((s) => [s.no!, s])), TEST_ROUTES, r.data!);
    expect(hasStudentChanges(d)).toBe(false);
    expect(d.unchanged).toBe(6);
  });
  it("the blank template has no students and is refused until filled in", () => {
    const bytes = buildStudentWorkbook({ yearName: "2026-2027", classes: ["1A"], routes: [], students: [] });
    expect(codes(readStudentImport(bytes, ctx()), "error")).toEqual(["no_students"]);
  });
});

describe("comparing an upload with the app", () => {
  it("lists new, changed, moved, left, missing and unchanged students and route changes", () => {
    const existing = numbered();
    const before = new Map(existing.map((s) => [s.no!, s]));
    const upload: StudentRow[] = existing.slice(0, 5).map((s) => ({ ...s, guardians: [...s.guardians] }));
    upload[0] = { ...upload[0], classCode: "5A" }; // moved
    upload[1] = { ...upload[1], status: "left", leftOn: "2026-12-10" }; // left
    upload[2] = { ...upload[2], guardians: [{ ...upload[2].guardians[0], phone: "+97330000099" }] }; // guardian phone
    upload.push({ ...testStudents()[0], nameEn: "Test Pupil New" }); // new
    const routes = [TEST_ROUTES[0], { ...TEST_ROUTES[1], nameEn: "Renamed" }, { code: "R3", nameEn: "Three", nameAr: "ثلاثة", notes: null }];
    const d = diffStudents(before, TEST_ROUTES, { students: upload, routes });
    expect(d.added).toEqual(["Test Pupil New (1A)"]);
    expect(d.changed).toEqual([
      { no: "S00001", name: "Test Pupil Alpha", fields: ["class"] },
      { no: "S00003", name: "Test Pupil Gamma", fields: ["guardians"] },
    ]);
    expect(d.left).toEqual(["S00002 Test Pupil Beta"]);
    expect(d.missing).toEqual(["S00006 Test Pupil Zeta"]);
    expect(d.unchanged).toBe(2);
    expect(d.routes).toEqual({ added: ["R3"], changed: ["R2"], removed: [] });
  });
});
