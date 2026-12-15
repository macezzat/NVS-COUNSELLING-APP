/**
 * Layout of 00-FRM-06 NVS Student, Guardian and Bus Import Workbook: sheet names and column
 * headings (English / Arabic). The reader finds columns by the English part of the heading,
 * so columns may be moved but not renamed. Title rows 1-3, headings on row 4, data from row 5.
 */

export const FORM_CODE = "00-FRM-06";
export const FORM_TITLE_EN = "NVS Student, Guardian and Bus Import Workbook";
export const FORM_TITLE_AR = "ملف استيراد الطلبة وأولياء الأمور والحافلات";
export const FORM_VERSION = "v1.0";

export const SHEET = { readMe: "Read me", students: "Students", routes: "Bus routes", lists: "Lists" } as const;

export const HEADING_ROW = 4;
export const FIRST_DATA_ROW = 5;
/** Rows prepared (styled, with drop-downs) in a downloaded workbook beyond the filled ones. */
export const SPARE_ROWS = 300;

export const GUARDIAN_SLOTS = 3;

export const STUDENT_COLUMNS = [
  { key: "no", heading: "Student no. / رقم الطالب", width: 12 },
  { key: "nameEn", heading: "Name (English) / الاسم (بالإنجليزية)", width: 30 },
  { key: "nameAr", heading: "Name (Arabic) / الاسم (بالعربية)", width: 30 },
  { key: "class", heading: "Class / الصف", width: 9 },
  { key: "bus", heading: "Bus student / طالب حافلة", width: 12 },
  { key: "route", heading: "Bus route / خط الحافلة", width: 12 },
  { key: "status", heading: "Status / الحالة", width: 16 },
  { key: "leftOn", heading: "Date left / تاريخ المغادرة", width: 14 },
  ...Array.from({ length: GUARDIAN_SLOTS }, (_, i) => [
    { key: `g${i + 1}Name`, heading: `Guardian ${i + 1} name / اسم ولي الأمر ${i + 1}`, width: 26 },
    { key: `g${i + 1}Relation`, heading: `Guardian ${i + 1} relation / صلة القرابة ${i + 1}`, width: 20 },
    { key: `g${i + 1}Phone`, heading: `Guardian ${i + 1} phone / هاتف ولي الأمر ${i + 1}`, width: 16 },
    { key: `g${i + 1}Collect`, heading: `Guardian ${i + 1} may collect / يحق له الاستلام ${i + 1}`, width: 13 },
  ]).flat(),
] as const;

export const ROUTE_COLUMNS = [
  { key: "code", heading: "Route code / رمز الخط", width: 12 },
  { key: "nameEn", heading: "Route name (English) / اسم الخط (بالإنجليزية)", width: 30 },
  { key: "nameAr", heading: "Route name (Arabic) / اسم الخط (بالعربية)", width: 30 },
  { key: "notes", heading: "Notes / ملاحظات", width: 40 },
] as const;

/** Drop-down values: English / Arabic; the English part is what counts. */
export const YES_NO = ["Yes / نعم", "No / لا"] as const;
export const STATUS_VALUES = ["Enrolled / مسجل", "Left / غادر"] as const;
export const RELATION_VALUES = [
  "Father / الأب",
  "Mother / الأم",
  "Other relative / قريب آخر",
  "Other guardian / ولي أمر آخر",
] as const;

/** English part of a heading or value ("Yes / نعم" -> "yes"). */
export const englishKey = (v: unknown) => String(v ?? "").split(" / ")[0].trim().toLowerCase();
