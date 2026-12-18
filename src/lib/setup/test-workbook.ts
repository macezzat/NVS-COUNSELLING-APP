import { strToU8, zipSync } from "fflate";
import type { CellValue } from "./xlsx";

/**
 * Builds small .xlsx files for tests and for the development project, with INVENTED people
 * only (reserved .test domain). Sheet layout follows 00-FRM-03 v0.5: title rows, headings on
 * row 4, data from row 5.
 */

export type SheetRows = CellValue[][];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function colName(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function sheetXml(rows: SheetRows): string {
  const body = rows
    .map((cells, i) => {
      const r = i + 1;
      const cs = cells
        .map((v, j) => {
          const ref = `${colName(j + 1)}${r}`;
          if (v === null || v === undefined) return "";
          if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
          if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r}">${cs}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function buildXlsx(sheets: Record<string, SheetRows>): Uint8Array {
  const names = Object.keys(sheets);
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
        .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("")}</Relationships>`,
    ),
  };
  names.forEach((n, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheets[n]))));
  return zipSync(files);
}

const titled = (title: string, headings: string[], rows: SheetRows): SheetRows => [[title], ["Invented test data"], [], headings, ...rows];

/** An invented 2026-2027 workbook that imports with no errors. */
export function inventedSheets(): Record<string, SheetRows> {
  return {
    Year: titled("Year / العام", ["Code", "Item / البند", "Value / القيمة"], [
      ["YEAR_NAME", "Academic year", "2026-2027"],
      ["ADMIN_RETURN", "Administration return", "2026-08-10"],
      ["STAFF_RETURN", "All teachers return", "2026-08-16"],
      ["FIRST_DAY", "First day for students", "2026-08-30"],
      ["T1_START", "Term 1 start", "2026-08-30"],
      ["T1_END", "Term 1 end", "2027-01-28"],
      ["T2_START", "Term 2 start", "2027-02-01"],
      ["T2_END", "Term 2 end", "2027-06-24"],
      ["LAST_DAY", "Last day for students", "2027-06-24"],
      ["STAFF_LAST", "Last day for staff", "2027-06-30"],
      ["WEEKEND", "Weekend days", "Friday, Saturday"],
      ["SCHOOL_DAYS", "School days in the year", 190],
    ]),
    Calendar: titled("Holidays", ["From / من", "To / إلى", "Name / الاسم", "Type / النوع", "School days lost"], [
      ["2026-12-13", "2026-12-31", "Winter break / عطلة الشتاء", "School holiday", null],
      ["2027-03-07", "2027-03-11", "Spring break / عطلة الربيع", "School holiday", null],
    ]),
    "Bell Schedules": titled("Bell", ["Event code", "Event / الحدث", "Schedule A time", "Schedule B time"], [
      ["DAY_START", "Supervisor arrives", "06:45", "06:45"],
      ["ASM_START", "Morning assembly starts", 0.302083333333333, 0.302083333333333],
      ["P7_START", "Period 7 starts", null, "13:00"],
      ["REPORT_DEADLINE", "Daily report deadline", "14:30", "14:30"],
    ]),
    Buildings: titled(
      "Buildings",
      [
        "Building / المبنى",
        "Grades / الصفوف",
        "Schedule / الجدول",
        "Bus students? / طلبة حافلات",
        "Building supervisor / المشرفة",
        "Social counsellor / الأخصائي",
        "Cleaner / العاملة",
        "Classes / عدد الصفوف",
        "Supervisor email / بريد المشرفة",
        "Counsellor email / بريد الأخصائي",
      ],
      [
        ["Building 6", "Grades 5-6", "A+B", "Yes", "Ms. Test Six", null, "Test Cleaner Six", 2, "supervisor.b6@nvs-dev.test", null],
        ["Building 7", "Grades 1-2", "A", "No", "Ms. Test Seven", "Ms. Test Counsellor", "Test Cleaner Seven", 1, "supervisor.b7@nvs-dev.test", "counsellor.b7@nvs-dev.test"],
      ],
    ),
    Classes: titled("Classes", ["Class / الصف", "Grade / المرحلة", "Building / المبنى", "Room / القاعة", "Schedule / الجدول", "Students / الطلبة", "Class teacher / رائد الفصل"], [
      ["5A", 5, "Building 6", "R601", "A", 20, null],
      ["6A", 6, "Building 6", null, "B", 22, null],
      ["1A", 1, "Building 7", null, "A", 18, "Ms. Test Teacher"],
      ["Total / المجموع", null, null, null, null, 60, null],
    ]),
    Roles: titled("Roles", ["Role code", "Role / الدور", "Person this year / الشخص", "Email / البريد", "Main duties"], [
      ["HEAD_SCO", "Head of Social Counselling Office", "Test Head of Office (acting)", "Head.Office@nvs-dev.test", "Walk-throughs"],
      ["HR_HEAD", "Head of HR", "Test HR Head", null, "Arrival check"],
      ["ATT_CHECKER", "Attendance checker", "Test Checker", "checker@nvs-dev.test", "Checks"],
      ["BUS_COLLECTOR", "Bus roster collector", "Test Bus Collector", "bus.collector@nvs-dev.test", "Bus rosters"],
      ["NURSE", "School nurse", "Test Nurse", "nurse@nvs-dev.test", "Clinic"],
    ]),
    "Duty Schedules": titled("Duty Schedules", ["Duty code", "Day / اليوم", "Person / الشخص", "Email / البريد"], dutyRows([0, 1, 2, 3, 4])),
    Departments: titled(
      "Departments",
      ["Department code", "Department / القسم", "Head of department / رئيس القسم", "Head email / بريد رئيس القسم", "Grades / الصفوف", "Senior leader / نائب المدير المسؤول", "Senior leader email / بريد نائب المدير"],
      [
        ["MATH", "Mathematics / الرياضيات", "Test Head of Mathematics", "hod.math@nvs-dev.test", null, "Test Vice Principal", "vice.principal@nvs-dev.test"],
        ["SCI", "Science / العلوم", null, null, null, "Test Vice Principal", "vice.principal@nvs-dev.test"],
      ],
    ),
    Teachers: titled("Teachers", ["Teacher / المعلم", "الاسم", "Email / البريد", "Department codes / رموز الأقسام", "Name in the timetable / الاسم في الجدول"], [
      ["Test Teacher", "معلم (تجريبي)", "teacher@nvs-dev.test", "MATH", "T. Teacher"],
      ["Test Teacher Two", "معلم ثانٍ (تجريبي)", "teacher.two@nvs-dev.test", "SCI, MATH", null],
    ]),
    Subjects: titled("Subjects", ["Subject code", "Subject / المادة", "Department code / رمز القسم", "Names in the timetable / الأسماء في الجدول"], [
      ["MATH", "Mathematics / الرياضيات", "MATH", "Math; Maths"],
      ["BIO", "Biology / الأحياء", "SCI", null],
      ["CHEM", "Chemistry / الكيمياء", "SCI", "Chem"],
    ]),
    "Targets and Rules": titled("Targets", ["Code", "Target or rule / المستهدف أو القاعدة", "Value / القيمة"], [
      ["RATE_ABSENCE", "Absence rate target (maximum) / الحد الأعلى للغياب", 0.005],
      ["RATE_LATE", "Lateness rate target", 0.005],
      ["RATE_VIOLATION", "Violation rate target", 0.005],
      ["ABS_MILESTONES", "Absence milestones (days)", "3, 5, 7"],
      ["ABS_EXCUSED", "Excused absence milestones (days)", "4, 7, 11"],
      ["ABS_LONG", "Long absence without excuse (days)", 10],
      ["LATE_REPEAT", "Repeated lateness", 3],
      ["LATE_DAY", "Late arrivals that count as one day of absence", 3],
      ["LESSON_ATT_MIN", "Lesson attendance recorded within (minutes)", 10],
      ["LESSON_CHECK_MIN", "Result for a student missing from a lesson within (minutes)", 10],
      ["LESSON_MISS_WEEK", "Lessons not recorded in a week that count as one warning level", 3],
      ["SUBJ_ABS_LOW", "Subject absence without excuse, 1-2 lessons a week", "3, 5, 7"],
      ["SUBJ_ABS_HIGH", "Subject absence without excuse, 3 or more lessons a week", "6, 9, 14"],
      ["SUBJ_EXC_LOW", "Subject absence with excuse, 1-2 lessons a week", "4, 7, 11"],
      ["SUBJ_EXC_HIGH", "Subject absence with excuse, 3 or more lessons a week", "8, 14, 21"],
      ["LESSON_LATE", "Lateness to lessons: deduction from lateness no.", 3],
      ["LESSON_LATE_MARK", "Mark for each lateness to a lesson", 0.25],
      ["MEET_REPLY_DAYS", "Answer a meeting request within (school days)", 1],
      ["MEET_REPLY_MIN", "Answer at the latest before the meeting (minutes)", 120],
      ["ESC_MONTHS", "Escalations count for (months)", 6],
      ["HR_START_DAYS", "HR writes the fault within (days)", 7],
      ["HR_DECIDE_DAYS", "HR decides within (days after the hearing)", 15],
      ["HR_KNOWN_DAYS", "No penalty after (days from when the fault became known)", 30],
      ["HR_COMPLAINT_DAYS", "Complaint against a penalty within (working days)", 7],
      ["PEN_LIFT_SHORT", "Warning or notice lifted after (months)", 6],
      ["PEN_LIFT_LONG", "Other penalties lifted after (months)", 12],
      ["COUNSELLOR_MIN", "Counsellor attends a referral within (minutes)", 15],
      ["REPORT_ONTIME", "Daily reports on time", 0.95],
      ["VERIFY_MATCH", "Verification match rate", 0.95],
      ["SCORE_CAP", "Suggested score cap", 2],
      ["HYGIENE_MIN", "Hygiene score average", 8],
      ["SURVEY_MIN", "Teacher survey average", 3],
      ["LEADERSHIP_MIN", "Classes with leadership roles", 0.9],
      ["REVIEW_GOOD", "Evaluation: Good from", 2.75],
      ["REVIEW_EXC", "Evaluation: Outstanding from", 3.6],
      ["ESCALATION", "Missed report steps", "Verbal, written, final written, then HR meeting"],
      ["WEEKLY_REVIEW", "Weekly summary review", "Saturday morning"],
      ["REVIEW_CYCLE", "Performance review cycle", "PERFORM (HR)"],
    ]),
    "Routine - Supervisors": titled("Routine", ["Action", "الإجراء", "Event code", "Offset (min)", "Duration (min)", "Applies to", "Recorded in"], [
      ["Arrive and open the building", "الحضور وفتح المبنى", "DAY_START", 0, 5, "All", "Daily Report"],
      ["Morning assembly", "الطابور الصباحي", "ASM_START", 0, 15, "All", "Form 2"],
      ["Change of period 6 to 7", "تبديل الحصة 6 إلى 7", "P7_START", -5, 5, "B", "Daily Report"],
      ["Submit the Daily Report", "إرسال التقرير اليومي", "REPORT_DEADLINE", -20, 20, "All", "04.5-FRM-01"],
    ]),
  };
}

/**
 * The invented workbook with a full bell table and supervisor routine, for control engine tests.
 * `day` is made a school day: the weekend is two other weekdays and no holiday covers it.
 */
/** Late-arrival gate duty: the invented B7 counsellor on the given weekdays (0 = Sunday). */
function dutyRows(days: number[]): SheetRows {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return days.map((d) => ["LATE_GATE", names[d], "Ms. Test Counsellor", "counsellor.b7@nvs-dev.test"]);
}

export interface LivePeriod {
  /** "HH:MM" of an extra period 8 in both schedules, so lesson attendance can be tested at any time. */
  start: string;
  end: string;
}

export function controlTestSheets(day: string, live?: LivePeriod): Record<string, SheetRows> {
  const sheets = inventedSheets();
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const wd = new Date(`${day}T00:00:00Z`).getUTCDay();
  const weekend = [(wd + 2) % 7, (wd + 3) % 7].sort().map((d) => names[d]).join(", ");
  sheets.Year = sheets.Year.map((r) => (r[0] === "WEEKEND" ? [r[0], r[1], weekend] : r));
  const schoolDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== (wd + 2) % 7 && d !== (wd + 3) % 7);
  sheets["Duty Schedules"] = [...sheets["Duty Schedules"].slice(0, 4), ...dutyRows(schoolDays)];
  sheets.Calendar = sheets.Calendar.filter((r, i) => i < 4 || !(typeof r[0] === "string" && r[0] <= day && day <= String(r[1])));
  const head = sheets["Bell Schedules"].slice(0, 4);
  sheets["Bell Schedules"] = [
    ...head,
    ["DAY_START", "Supervisor arrives", "06:45", "06:45"],
    ["ASM_START", "Morning assembly starts", "07:15", "07:15"],
    ["ASM_END", "Morning assembly ends", "07:30", "07:30"],
    ["BUS_ROSTER", "Bus rosters handed to the bus roster collector", "07:45", "07:45"],
    ["ATT_DEADLINE", "Attendance in the app complete", "08:00", "08:00"],
    ["P1_START", "Period 1 starts", "07:35", "07:35"],
    ["P1_END", "Period 1 ends", "08:20", "08:20"],
    ["P2_START", "Period 2 starts", "08:25", "08:25"],
    ["P2_END", "Period 2 ends", "09:10", "09:10"],
    ["P3_START", "Period 3 starts", "09:45", "09:15"],
    ["P3_END", "Period 3 ends", "10:30", "10:00"],
    ["CALLS_DEADLINE", "Parents of absent students called", "08:30", "08:30"],
    ["BRK_START", "Break starts", "09:10", "10:00"],
    ["BRK_END", "Break ends", "09:40", "10:30"],
    ["P4_END", "Period 4 ends", "11:20", "11:20"],
    ["P7_START", "Period 7 starts", null, "13:00"],
    ["P7_END", "Period 7 ends", null, "13:45"],
    ...(live ? [["P8_START", "Period 8 starts", live.start, live.start], ["P8_END", "Period 8 ends", live.end, live.end]] : []),
    ["DIS_END", "Dismissal ends", "13:30", "14:00"],
    ["REPORT_DEADLINE", "Daily report deadline", "14:30", "14:30"],
  ];
  const routineHead = sheets["Routine - Supervisors"].slice(0, 4);
  sheets["Routine - Supervisors"] = [
    ...routineHead,
    ["Arrive and open the building", "الحضور وفتح المبنى", "DAY_START", 0, 5, "All", "Daily Report"],
    ["Morning assembly", "الطابور الصباحي", "ASM_START", 0, 15, "All", "Form 2"],
    ["Change of period 1 to 2", "تبديل الحصة 1 إلى 2", "P1_END", 0, 5, "All", "Daily Report"],
    ["Break (Grades 1-5)", "الفسحة (الصفوف 1-5)", "BRK_START", 0, 5, "A", "Daily Report"],
    ["Break (Grades 6-12)", "الفسحة (الصفوف 6-12)", "BRK_START", 0, 5, "B", "Daily Report"],
    ["Change of period 4 to 5", "تبديل الحصة 4 إلى 5", "P4_END", 0, 5, "All", "Daily Report"],
    ["Close the building", "إغلاق المبنى", "DIS_END", 0, 15, "All", "Form 1"],
    ["Submit the Daily Report", "إرسال التقرير اليومي", "REPORT_DEADLINE", -20, 20, "All", "04.5-FRM-01"],
  ];
  return sheets;
}
