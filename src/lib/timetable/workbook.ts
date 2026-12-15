import { weekdayOf } from "@/lib/setup/parse-workbook";
import { readWorkbook, WorkbookReadError, type CellValue } from "@/lib/setup/xlsx";
import { colName, STYLE, writeWorkbook, type WriteSheet } from "@/lib/setup/xlsx-write";
import { readAsc, TimetableReadError } from "./asc";
import { dayName, resolveTimetable } from "./resolve";
import type { RawLesson, TimetableContext, TimetableLesson, TimetableParse } from "./types";

/** 00-FRM-07 Class Timetable Import Workbook: the Excel form, and reading either kind of file. Pure. */

export const FORM = { code: "00-FRM-07", version: "v0.1", titleEn: "NVS Class Timetable Import Workbook", titleAr: "ملف استيراد جدول الحصص" } as const;
export const SHEET = "Timetable";
const FIRST_ROW = 5;

const COLUMNS = [
  { heading: "Class / الصف", width: 10 },
  { heading: "Day / اليوم", width: 22 },
  { heading: "Period / الحصة", width: 10 },
  { heading: "Subject / المادة", width: 34 },
  { heading: "Teacher 1 / المعلم 1", width: 30 },
  { heading: "Teacher 2 / المعلم 2", width: 30 },
  { heading: "Room / القاعة", width: 12 },
  { heading: "Group / المجموعة", width: 16 },
] as const;

const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export interface TimetableWorkbookInput {
  yearName: string;
  context: TimetableContext;
  lessons: TimetableLesson[];
}

export function buildTimetableWorkbook({ yearName, context, lessons }: TimetableWorkbookInput): Uint8Array {
  const last = FIRST_ROW + lessons.length + 1500 - 1;
  const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => !context.weekendDays.includes(d));
  const dayText = (d: number) => `${dayName(d)} / ${DAYS_AR[d]}`;
  const teacherName = (mail: string) => context.teachers.find((t) => t.email === mail)?.name ?? mail;
  const subjectName = (code: string) => context.subjects.find((s) => s.code === code)?.nameEn ?? code;
  const columns: [string, (string | number)[]][] = [
    ["Class / الصف", context.classes.map((c) => c.code)],
    ["Day / اليوم", days.map(dayText)],
    ["Period / الحصة", [...new Set([...context.periods.A, ...context.periods.B])].sort((a, b) => a - b)],
    ["Subject / المادة", context.subjects.map((s) => s.nameEn)],
    ["Teacher / المعلم", context.teachers.map((t) => t.name)],
  ];
  const ref = (i: number) => `Lists!$${colName(i + 1)}$2:$${colName(i + 1)}$${Math.max(2, columns[i][1].length + 1)}`;
  const range = (c: string) => `${c}${FIRST_ROW}:${c}${last}`;
  const title = `${FORM.code} ${FORM.titleEn} ${FORM.version} / ${FORM.titleAr}`;

  const readMe: WriteSheet = {
    name: "Read me",
    widths: [110],
    rows: [
      [{ value: title, style: STYLE.title }],
      [`New Vision School | ${yearName} | ${FORM.version}`],
      [],
      [{ value: "Purpose / الغرض", style: STYLE.heading }],
      ["The weekly class timetable for lesson attendance in the app. Use this form when the aSc export file cannot be used."],
      ["جدول الحصص الأسبوعي لتسجيل الحضور في كل حصة داخل التطبيق. يُستخدم هذا النموذج عند تعذر استخدام ملف aSc."],
      [],
      [{ value: "How to fill in / طريقة التعبئة", style: STYLE.heading }],
      ["1. One row for each lesson of a class: class, day, period, subject and teacher. Choose from the lists."],
      ["١. صف واحد لكل حصة: الصف واليوم ورقم الحصة والمادة والمعلم. اختر من القوائم."],
      ["2. Two teachers sharing a lesson: use Teacher 1 and Teacher 2."],
      ["٢. حصة يشترك فيها معلمان: استخدم عمودي المعلم 1 والمعلم 2."],
      ["3. A class split into groups: one row for each group, with the group's name in Group. Leave Group empty for the whole class."],
      ["٣. صف مقسم إلى مجموعات: صف في الجدول لكل مجموعة مع كتابة اسمها في عمود المجموعة. اترك العمود فارغًا للصف كاملًا."],
      ["4. Subjects and teachers come from the Annual Setup Workbook (00-FRM-03). A missing name is added there first."],
      ["٤. المواد والمعلمون من ملف الإعداد السنوي (00-FRM-03). يُضاف الاسم الناقص هناك أولًا."],
      ["5. Upload the whole timetable each time. The app shows the changes before they are saved."],
      ["٥. ارفع الجدول كاملًا في كل مرة. يعرض التطبيق التغييرات قبل حفظها."],
    ],
  };
  const timetable: WriteSheet = {
    name: SHEET,
    widths: COLUMNS.map((c) => c.width),
    freezeRows: 4,
    inputRanges: [`A${FIRST_ROW}:H${last}`],
    lists: [
      { range: range("A"), formula: ref(0) },
      { range: range("B"), formula: ref(1) },
      { range: range("C"), formula: ref(2) },
      { range: range("D"), formula: ref(3) },
      { range: range("E"), formula: ref(4) },
      { range: range("F"), formula: ref(4) },
    ],
    rows: [
      [{ value: `Class timetable / جدول الحصص: ${yearName}`, style: STYLE.title }],
      [{ value: "One row per lesson and class. / صف واحد لكل حصة ولكل صف دراسي.", style: STYLE.note }],
      [],
      COLUMNS.map((c) => ({ value: c.heading, style: STYLE.heading })),
      ...lessons.map((l) => [
        l.classCode, dayText(l.weekday), l.period, subjectName(l.subjectCode),
        l.teachers[0] ? teacherName(l.teachers[0]) : null, l.teachers[1] ? teacherName(l.teachers[1]) : null, l.room, l.group || null,
      ]),
    ],
  };
  const longest = Math.max(...columns.map(([, v]) => v.length));
  const lists: WriteSheet = {
    name: "Lists",
    widths: columns.map(() => 30),
    rows: [columns.map(([h]) => ({ value: h, style: STYLE.heading })), ...Array.from({ length: longest }, (_, i) => columns.map(([, v]) => v[i] ?? null))],
  };
  return writeWorkbook([readMe, timetable, lists]);
}

const str = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).trim());
const english = (v: CellValue | undefined) => str(v).split(" / ")[0].trim().toLowerCase();

/** Reads the filled-in form. Headings are found by their English part. */
function readForm(bytes: Uint8Array): { raw: RawLesson[]; missing: string[] } {
  const grid = readWorkbook(bytes).get(SHEET);
  if (!grid) return { raw: [], missing: [SHEET] };
  const head = grid.findIndex((r) => r?.some((v) => english(v) === "class") && r.some((v) => english(v) === "period"));
  const cols = COLUMNS.map((c) => (head < 0 ? -1 : grid[head].findIndex((v) => english(v) === english(c.heading))));
  const missing = COLUMNS.filter((_, i) => i < 5 && cols[i] < 0).map((c) => c.heading);
  if (missing.length) return { raw: [], missing };
  const raw: RawLesson[] = [];
  for (let r = head + 1; r < grid.length; r++) {
    const cell = (i: number) => (cols[i] < 0 ? "" : str(grid[r]?.[cols[i]]));
    if (![0, 1, 2, 3].some((i) => cell(i))) continue;
    const period = Number(cell(2) || NaN);
    raw.push({
      row: r, classText: cell(0), weekday: cell(1) ? weekdayOf(cell(1)) : null, period: Number.isInteger(period) ? period : null,
      subjectText: cell(3), teachers: [cell(4), cell(5)].filter(Boolean), room: cell(6), group: cell(7),
    });
  }
  return { raw, missing };
}

export type TimetableSource = "asc" | "workbook";

/** Excel files are zip archives ("PK"); everything else is read as the aSc XML export. */
export const sourceOf = (bytes: Uint8Array): TimetableSource => (bytes[0] === 0x50 && bytes[1] === 0x4b ? "workbook" : "asc");

export function readTimetable(bytes: Uint8Array, ctx: TimetableContext): TimetableParse & { source: TimetableSource } {
  const source = sourceOf(bytes);
  if (!ctx.subjects.length) return { source, lessons: null, issues: [{ level: "error", sheet: "", code: "no_subjects" }] };
  try {
    if (source === "workbook") {
      const { raw, missing } = readForm(bytes);
      if (missing.length) return { source, lessons: null, issues: missing.map((column) => ({ level: "error", sheet: SHEET, code: "missing_column", params: { column } })) };
      return { source, ...resolveTimetable(raw, ctx, SHEET) };
    }
    const { lessons, withoutClass } = readAsc(bytes, [0, 1, 2, 3, 4, 5, 6].filter((d) => !ctx.weekendDays.includes(d)));
    const result = resolveTimetable(lessons, ctx);
    if (withoutClass) result.issues.push({ level: "warning", sheet: "", code: "cards_without_class", params: { count: withoutClass } });
    return { source, ...result };
  } catch (e) {
    if (e instanceof WorkbookReadError || e instanceof TimetableReadError) return { source, lessons: null, issues: [{ level: "error", sheet: "", code: "not_a_timetable" }] };
    throw e;
  }
}

/** Every message the readers can give (a unit test checks that each has a text). */
export const ISSUE_CODES = [
  "bad_day", "bad_period", "two_lessons", "class_and_group", "unknown_class", "unknown_subject", "unknown_teacher", "teacher_clash",
  "lessons_without_teacher", "class_without_lessons", "no_lessons", "no_subjects", "missing_column", "cards_without_class", "not_a_timetable",
] as const;
