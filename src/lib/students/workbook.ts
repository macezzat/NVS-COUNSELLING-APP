import { colName, STYLE, writeWorkbook, type WriteCell, type WriteSheet, type WriteValue } from "@/lib/setup/xlsx-write";
import {
  FIRST_DATA_ROW,
  FORM_CODE,
  FORM_TITLE_AR,
  FORM_TITLE_EN,
  FORM_VERSION,
  GUARDIAN_SLOTS,
  RELATION_VALUES,
  ROUTE_COLUMNS,
  SHEET,
  SPARE_ROWS,
  STATUS_VALUES,
  STUDENT_COLUMNS,
  YES_NO,
} from "./layout";
import { RELATIONS, type BusRoute, type StudentRow } from "./types";

/**
 * Builds 00-FRM-06 for download: the blank template (no students) or the current list (the
 * students and routes the app holds, with their numbers), always with the year's classes in the
 * drop-downs. Pure.
 */

export interface WorkbookInput {
  yearName: string;
  classes: string[];
  routes: BusRoute[];
  students: StudentRow[];
}

const heading = (value: string): WriteCell => ({ value, style: STYLE.heading });
const bilingualYes = (v: boolean) => (v ? YES_NO[0] : YES_NO[1]);
const relationText = (r: StudentRow["guardians"][number]["relation"]) => RELATION_VALUES[RELATIONS.indexOf(r)];

export function studentRowCells(s: StudentRow): WriteValue[] {
  const cells: WriteValue[] = [
    s.no,
    s.nameEn,
    s.nameAr,
    s.classCode,
    bilingualYes(s.bus),
    s.routeCode,
    s.status === "left" ? STATUS_VALUES[1] : STATUS_VALUES[0],
    s.leftOn,
  ];
  for (let i = 0; i < GUARDIAN_SLOTS; i++) {
    const g = s.guardians[i];
    cells.push(g?.name ?? null, g ? relationText(g.relation) : null, g?.phone ?? null, g ? bilingualYes(g.mayCollect) : null);
  }
  return cells;
}

export function buildStudentWorkbook(input: WorkbookInput): Uint8Array {
  const title = `${FORM_CODE} ${FORM_TITLE_EN} ${FORM_VERSION} / ${FORM_TITLE_AR}`;
  const lastStudent = FIRST_DATA_ROW + input.students.length + SPARE_ROWS - 1;
  const lastRoute = FIRST_DATA_ROW + input.routes.length + 50 - 1;
  const col = (key: string) => colName(STUDENT_COLUMNS.findIndex((c) => c.key === key) + 1);
  const range = (key: string) => `${col(key)}${FIRST_DATA_ROW}:${col(key)}${lastStudent}`;

  const classes = [...input.classes].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const listColumns: [string, readonly string[]][] = [
    ["Class / الصف", classes],
    ["Yes or no / نعم أو لا", YES_NO],
    ["Status / الحالة", STATUS_VALUES],
    ["Relation / صلة القرابة", RELATION_VALUES],
  ];
  const listRef = (i: number) => `${SHEET.lists}!$${colName(i + 1)}$2:$${colName(i + 1)}$${Math.max(2, listColumns[i][1].length + 1)}`;

  const readMe: WriteSheet = {
    name: SHEET.readMe,
    widths: [110],
    rows: [
      [{ value: title, style: STYLE.title }],
      [`New Vision School | ${input.yearName} | ${FORM_VERSION}`],
      [],
      [{ value: "Purpose / الغرض", style: STYLE.heading }],
      ["The school's list of students, their guardians and bus routes for the app. The Registration Office keeps it; the app holds the master list."],
      ["قائمة المدرسة بالطلبة وأولياء أمورهم وخطوط الحافلات للتطبيق. يحتفظ بها مكتب التسجيل، والقائمة الأساسية محفوظة في التطبيق."],
      [],
      [{ value: "How to fill in / طريقة التعبئة", style: STYLE.heading }],
      ["1. Type only in the cells with blue text on a light yellow background. Do not rename sheets or headings."],
      ["١. اكتب فقط في الخلايا ذات النص الأزرق والخلفية الصفراء الفاتحة. لا تغيّر أسماء الأوراق أو العناوين."],
      ["2. Students: one row per student. Leave Student no. empty for a new student: the app gives the number."],
      ["٢. الطلبة: صف واحد لكل طالب. اترك رقم الطالب فارغًا للطالب الجديد، ويعطيه التطبيق رقمًا."],
      ["3. A bus student needs a bus route from the Bus routes sheet. Phones: 8 digits for Bahrain, or with the country code."],
      ["٣. طالب الحافلة يحتاج إلى خط من ورقة خطوط الحافلات. الهاتف: 8 أرقام للبحرين، أو مع رمز الدولة."],
      ["4. A student who leaves the school: set Status to Left and type the date. Nobody is removed from the app by leaving a row out."],
      ["٤. الطالب الذي يغادر المدرسة: اختر غادر في الحالة واكتب التاريخ. لا يُحذف أحد من التطبيق بحذف صفه من الملف."],
      ["5. To make changes later: download the current list from the app, change it, and upload it again."],
      ["٥. للتعديل لاحقًا: نزّل القائمة الحالية من التطبيق، وعدّلها، ثم ارفعها من جديد."],
      [],
      [{ value: "Personal data / البيانات الشخصية", style: STYLE.heading }],
      ["No ID (CPR) numbers anywhere in this file: the app refuses a file that contains them. Keep the file in the Registration Office's folder only; do not email or share it."],
      ["لا تُكتب أرقام الهوية (الرقم الشخصي) في أي مكان من هذا الملف، ويرفض التطبيق أي ملف يحتوي عليها. احفظ الملف في مجلد مكتب التسجيل فقط، ولا ترسله بالبريد أو تشاركه."],
    ],
  };

  const students: WriteSheet = {
    name: SHEET.students,
    widths: STUDENT_COLUMNS.map((c) => c.width),
    freezeRows: 4,
    inputRanges: [`A${FIRST_DATA_ROW}:${colName(STUDENT_COLUMNS.length)}${lastStudent}`],
    lists: [
      { range: range("class"), formula: listRef(0) },
      { range: range("bus"), formula: listRef(1) },
      { range: range("route"), formula: `'${SHEET.routes}'!$A$${FIRST_DATA_ROW}:$A$${lastRoute}` },
      { range: range("status"), formula: listRef(2) },
      ...Array.from({ length: GUARDIAN_SLOTS }, (_, i) => [
        { range: range(`g${i + 1}Relation`), formula: listRef(3) },
        { range: range(`g${i + 1}Collect`), formula: listRef(1) },
      ]).flat(),
    ],
    rows: [
      [{ value: `Students / الطلبة: ${input.yearName}`, style: STYLE.title }],
      [{ value: "One row per student. Student no. is given by the app: leave it empty for a new student. / صف واحد لكل طالب. رقم الطالب يعطيه التطبيق: اتركه فارغًا للطالب الجديد.", style: STYLE.note }],
      [],
      STUDENT_COLUMNS.map((c) => heading(c.heading)),
      ...input.students.map(studentRowCells),
    ],
  };

  const routes: WriteSheet = {
    name: SHEET.routes,
    widths: ROUTE_COLUMNS.map((c) => c.width),
    freezeRows: 4,
    inputRanges: [`A${FIRST_DATA_ROW}:D${lastRoute}`],
    rows: [
      [{ value: `Bus routes / خطوط الحافلات: ${input.yearName}`, style: STYLE.title }],
      [{ value: "One row per route. Route codes: capital letters, digits and dashes, up to 12. / صف واحد لكل خط.", style: STYLE.note }],
      [],
      ROUTE_COLUMNS.map((c) => heading(c.heading)),
      ...input.routes.map((r) => [r.code, r.nameEn, r.nameAr, r.notes]),
    ],
  };

  const longest = Math.max(...listColumns.map(([, v]) => v.length));
  const lists: WriteSheet = {
    name: SHEET.lists,
    widths: listColumns.map(() => 26),
    rows: [
      listColumns.map(([h]) => heading(h)),
      ...Array.from({ length: longest }, (_, i) => listColumns.map(([, v]) => v[i] ?? null)),
    ],
  };

  return writeWorkbook([readMe, students, routes, lists]);
}

export const workbookFileName = (yearName: string, current: boolean) =>
  `${FORM_CODE} ${FORM_TITLE_EN} ${yearName}${current ? " (current list)" : ""} ${FORM_VERSION}.xlsx`;
