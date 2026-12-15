import type { BusRoute, StudentRow } from "./types";

/**
 * INVENTED students, guardians and bus routes for tests and the development project only.
 * Classes are those of the invented year workbook (src/lib/setup/test-workbook.ts): 5A and 6A in
 * Building 6 (bus students), 1A in Building 7 (no bus students). Phone numbers are made up.
 */

export const TEST_ROUTES: BusRoute[] = [
  { code: "R1", nameEn: "Test route one", nameAr: "الخط التجريبي الأول", notes: null },
  { code: "R2", nameEn: "Test route two", nameAr: "الخط التجريبي الثاني", notes: "Invented" },
];

const parent = (name: string, relation: "Father" | "Mother", n: number, mayCollect = true) => ({
  name,
  relation,
  phone: `+97330000${String(n).padStart(3, "0")}`,
  mayCollect,
});

/** New students (no numbers yet), as in a first upload. */
export function testStudents(): StudentRow[] {
  return [
    { no: null, nameEn: "Test Pupil Alpha", nameAr: "طالب تجريبي ألف", classCode: "1A", bus: false, routeCode: null, status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Alpha", "Father", 1), parent("Test Mother Alpha", "Mother", 2, false)] },
    { no: null, nameEn: "Test Pupil Beta", nameAr: "طالب تجريبي باء", classCode: "1A", bus: false, routeCode: null, status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Beta", "Mother", 3)] },
    // Siblings: Gamma (1A) and Delta (5A) share their father.
    { no: null, nameEn: "Test Pupil Gamma", nameAr: "طالب تجريبي جيم", classCode: "1A", bus: false, routeCode: null, status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Gamma", "Father", 4)] },
    { no: null, nameEn: "Test Pupil Delta", nameAr: "طالب تجريبي دال", classCode: "5A", bus: true, routeCode: "R1", status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Gamma", "Father", 4)] },
    { no: null, nameEn: "Test Pupil Epsilon", nameAr: "طالب تجريبي هاء", classCode: "5A", bus: true, routeCode: "R2", status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Epsilon", "Mother", 5)] },
    { no: null, nameEn: "Test Pupil Zeta", nameAr: "طالب تجريبي واو", classCode: "6A", bus: false, routeCode: null, status: "enrolled", leftOn: null,
      guardians: [parent("Test Parent Zeta", "Father", 6)] },
  ];
}
