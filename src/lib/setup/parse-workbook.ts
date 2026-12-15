import { isRoleCode, type RoleCode } from "@/lib/auth/permissions";
import { formatClock, parseClock, schedulesOf, type Schedule } from "@/lib/time/bell";
import { countSchoolDays } from "./school-days";
import { isTargetCode, parseNumberList, TARGET_KINDS } from "./targets";
import { DUTY_CODES, type DutyAssignment, type DutyCode } from "./types";
import type {
  BellEvent,
  Building,
  CalendarEntry,
  Department,
  Issue,
  ParseResult,
  RoleHolder,
  RoutineAppliesTo,
  RoutineItem,
  SchoolClass,
  SchoolSubject,
  Target,
  Teacher,
  YearInfo,
} from "./types";
import {
  readWorkbook,
  serialToIsoDate,
  serialToMinutes,
  WorkbookReadError,
  type CellValue,
  type WorkbookData,
} from "./xlsx";

/**
 * Reads the Annual Setup Workbook (00-FRM-03, v0.1 to v0.5) into a year setup and a list of
 * problems. Sheets and columns are found by their names (the workbook forbids renaming them),
 * by the English part of each heading. Pure: no database, no clock.
 */

export const SHEETS = {
  year: "Year",
  calendar: "Calendar",
  bells: "Bell Schedules",
  buildings: "Buildings",
  classes: "Classes",
  roles: "Roles",
  targets: "Targets and Rules",
  routine: "Routine - Supervisors",
  duties: "Duty Schedules",
  departments: "Departments",
  teachers: "Teachers",
  subjects: "Subjects",
} as const;

const YEAR_DATE_CODES = [
  "ADMIN_RETURN",
  "STAFF_RETURN",
  "FIRST_DAY",
  "T1_START",
  "T1_END",
  "T2_START",
  "T2_END",
  "LAST_DAY",
  "STAFF_LAST",
] as const;
type YearDateCode = (typeof YEAR_DATE_CODES)[number];

/** Each pair must be in order; `strict` pairs must not fall on the same day. */
const DATE_ORDER: [YearDateCode, YearDateCode, boolean][] = [
  ["ADMIN_RETURN", "STAFF_RETURN", false],
  ["STAFF_RETURN", "FIRST_DAY", false],
  ["FIRST_DAY", "T1_START", false],
  ["T1_START", "T1_END", true],
  ["T1_END", "T2_START", true],
  ["T2_START", "T2_END", true],
  ["T2_END", "LAST_DAY", false],
  ["LAST_DAY", "STAFF_LAST", false],
];

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------------------
// Cell helpers
// ---------------------------------------------------------------------------

/** English part of a heading ("Value / القيمة" -> "value"). */
const headingKey = (v: CellValue) => String(v ?? "").split(" / ")[0].trim().toLowerCase();

export function text(v: CellValue | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** "Winter break / عطلة الشتاء" -> ["Winter break", "عطلة الشتاء"]. */
export function splitBilingual(value: string): [string, string] {
  const i = value.indexOf(" / ");
  return i < 0 ? [value.trim(), ""] : [value.slice(0, i).trim(), value.slice(i + 3).trim()];
}

/** Excel date, "YYYY-MM-DD" or "dd/mm/yyyy" -> "YYYY-MM-DD", or null. */
export function toIsoDate(v: CellValue | undefined): string | null {
  if (typeof v === "number" && v > 0) return serialToIsoDate(v);
  const s = text(v);
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return valid(+m[3], +m[2], +m[1]);
  return null;
}

function valid(y: number, mo: number, d: number): string | null {
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Excel time or "HH:MM" -> "HH:MM", or null. */
export function toClock(v: CellValue | undefined): string | null {
  if (typeof v === "number" && v >= 0) return formatClock(serialToMinutes(v));
  const s = text(v);
  if (!s) return null;
  try {
    return formatClock(parseClock(s));
  } catch {
    return null;
  }
}

function toInt(v: CellValue | undefined): number | null {
  const n = typeof v === "number" ? v : Number(text(v) ?? NaN);
  return Number.isInteger(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Tables found by heading
// ---------------------------------------------------------------------------

interface Row {
  row: number;
  get(heading: string): CellValue | undefined;
}

class Collector {
  issues: Issue[] = [];
  error(sheet: string, code: string, params?: Issue["params"], row?: number) {
    this.issues.push({ level: "error", sheet, code, params, row });
  }
  warn(sheet: string, code: string, params?: Issue["params"], row?: number) {
    this.issues.push({ level: "warning", sheet, code, params, row });
  }
  get hasErrors() {
    return this.issues.some((i) => i.level === "error");
  }
}

function readTable(
  data: WorkbookData,
  sheet: string,
  required: string[],
  optional: string[],
  out: Collector,
): Row[] | null {
  const grid = data.get(sheet);
  if (!grid) {
    out.error(sheet, "missing_sheet", { sheet });
    return null;
  }
  const first = required[0].toLowerCase();
  let headerRow = -1;
  for (let r = 1; r < Math.min(grid.length, 30); r++) {
    if (grid[r]?.some((v) => headingKey(v) === first)) {
      headerRow = r;
      break;
    }
  }
  const columns = new Map<string, number>();
  if (headerRow > 0) {
    grid[headerRow].forEach((v, col) => {
      if (v !== undefined && !columns.has(headingKey(v))) columns.set(headingKey(v), col);
    });
  }
  const missing = required.filter((h) => !columns.has(h.toLowerCase()));
  if (missing.length) {
    for (const heading of missing) out.error(sheet, "missing_heading", { heading });
    return null;
  }
  const used = [...required, ...optional].map((h) => columns.get(h.toLowerCase())).filter((c) => c !== undefined);
  const rows: Row[] = [];
  for (let r = headerRow + 1; r < grid.length; r++) {
    const cells = grid[r];
    if (!cells || used.every((c) => text(cells[c]) === null)) continue;
    rows.push({
      row: r,
      get: (heading) => {
        const c = columns.get(heading.toLowerCase());
        return c === undefined ? undefined : cells[c];
      },
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

function parseYear(data: WorkbookData, out: Collector): YearInfo | null {
  const sheet = SHEETS.year;
  const rows = readTable(data, sheet, ["Code", "Value"], [], out);
  if (!rows) return null;
  const values = new Map<string, { value: CellValue | undefined; row: number }>();
  for (const r of rows) {
    const code = text(r.get("Code"));
    if (code) values.set(code.toUpperCase(), { value: r.get("Value"), row: r.row });
  }

  const name = text(values.get("YEAR_NAME")?.value);
  if (!name) out.error(sheet, "missing_value", { field: "YEAR_NAME" });
  else if (!/^\d{4}-\d{4}$/.test(name)) out.error(sheet, "bad_year_name", { value: name });

  const dates = {} as Record<YearDateCode, string>;
  for (const code of YEAR_DATE_CODES) {
    const cell = values.get(code);
    const iso = toIsoDate(cell?.value);
    if (!cell || text(cell.value) === null) out.error(sheet, "missing_value", { field: code });
    else if (!iso) out.error(sheet, "bad_date", { field: code, value: String(cell.value) }, cell.row);
    else dates[code] = iso;
  }
  for (const [a, b, strict] of DATE_ORDER) {
    if (dates[a] && dates[b] && (strict ? dates[a] >= dates[b] : dates[a] > dates[b])) {
      out.error(sheet, "date_order", { first: a, second: b });
    }
  }

  const weekendText = text(values.get("WEEKEND")?.value);
  const weekendDays: number[] = [];
  if (!weekendText) out.error(sheet, "missing_value", { field: "WEEKEND" });
  else {
    for (const part of weekendText.split(/[,;]| and /).map((p) => p.trim().toLowerCase()).filter(Boolean)) {
      const day = WEEKDAYS.indexOf(part);
      if (day < 0) out.error(sheet, "unknown_weekday", { value: part });
      else weekendDays.push(day);
    }
  }

  const schoolDaysCell = values.get("SCHOOL_DAYS");
  const schoolDays = toInt(schoolDaysCell?.value);
  if (schoolDaysCell && text(schoolDaysCell.value) !== null && schoolDays === null) {
    out.warn(sheet, "bad_number", { field: "SCHOOL_DAYS", value: String(schoolDaysCell.value) }, schoolDaysCell.row);
  }

  if (!name || YEAR_DATE_CODES.some((c) => !dates[c])) return null;
  return {
    name,
    adminReturn: dates.ADMIN_RETURN,
    staffReturn: dates.STAFF_RETURN,
    firstDay: dates.FIRST_DAY,
    t1Start: dates.T1_START,
    t1End: dates.T1_END,
    t2Start: dates.T2_START,
    t2End: dates.T2_END,
    lastDay: dates.LAST_DAY,
    staffLast: dates.STAFF_LAST,
    weekendDays,
    schoolDays,
  };
}

function parseCalendar(data: WorkbookData, out: Collector, year: YearInfo | null): CalendarEntry[] {
  const sheet = SHEETS.calendar;
  const rows = readTable(data, sheet, ["From", "To", "Name", "Type"], [], out);
  if (!rows) return [];
  const entries: (CalendarEntry & { row: number })[] = [];
  for (const r of rows) {
    const from = toIsoDate(r.get("From"));
    const to = toIsoDate(r.get("To")) ?? from;
    const name = text(r.get("Name"));
    const kind = text(r.get("Type")) ?? "";
    if (!from) {
      out.error(sheet, "bad_date", { field: "From", value: String(r.get("From") ?? "") }, r.row);
      continue;
    }
    if (!to || to < from) {
      out.error(sheet, "calendar_from_after_to", { name: name ?? "" }, r.row);
      continue;
    }
    if (!name) out.warn(sheet, "missing_value", { field: "Name" }, r.row);
    const [nameEn, nameAr] = splitBilingual(name ?? "");
    const lower = kind.toLowerCase();
    const noSchool = lower.includes("holiday");
    if (!noSchool && !lower.includes("early dismissal")) out.warn(sheet, "calendar_unknown_type", { value: kind }, r.row);
    if (year && (from < year.adminReturn || to > year.staffLast)) {
      out.warn(sheet, "calendar_outside_year", { name: nameEn }, r.row);
    }
    entries.push({ from, to, nameEn, nameAr, kind, noSchool, row: r.row });
  }
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.from <= b.to && b.from <= a.to) {
        out.warn(sheet, "calendar_overlap", { name: b.nameEn, other: a.nameEn }, b.row);
      }
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drop the row number
  return entries.map(({ row: _row, ...e }) => e);
}

function parseBells(data: WorkbookData, out: Collector): BellEvent[] {
  const sheet = SHEETS.bells;
  const rows = readTable(data, sheet, ["Event code", "Event", "Schedule A time", "Schedule B time"], [], out);
  if (!rows) return [];
  const events: BellEvent[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const code = text(r.get("Event code"))?.toUpperCase();
    if (!code) continue;
    if (!/^[A-Z0-9_]+$/.test(code)) {
      out.error(sheet, "bad_code", { value: code }, r.row);
      continue;
    }
    if (seen.has(code)) out.error(sheet, "duplicate_code", { code }, r.row);
    seen.add(code);
    const times: Record<Schedule, string | null> = { A: null, B: null };
    for (const s of ["A", "B"] as const) {
      const raw = r.get(`Schedule ${s} time`);
      times[s] = toClock(raw);
      if (text(raw) !== null && times[s] === null) {
        out.error(sheet, "bad_time", { field: `${code} (${s})`, value: String(raw) }, r.row);
      }
    }
    if (!times.A && !times.B) out.warn(sheet, "bell_no_time", { code }, r.row);
    const [nameEn, nameAr] = splitBilingual(text(r.get("Event")) ?? code);
    events.push({ code, nameEn, nameAr, timeA: times.A, timeB: times.B });
  }
  if (!events.length) out.error(sheet, "empty_sheet", { sheet });
  return events;
}

/** "Building 7" -> "B7" */
export function buildingCodeOf(name: string): string | null {
  const m = /^(?:building\s*|b)(\d{1,2})$/i.exec(name.trim());
  return m ? `B${Number(m[1])}` : null;
}

function email(value: CellValue | undefined): string | null {
  const s = text(value);
  return s ? s.toLowerCase() : null;
}

function parseBuildings(data: WorkbookData, out: Collector): (Building & { classCount: number | null })[] {
  const sheet = SHEETS.buildings;
  const rows = readTable(
    data,
    sheet,
    ["Building", "Grades", "Schedule", "Bus students?", "Building supervisor", "Social counsellor", "Cleaner"],
    ["Classes", "Supervisor email", "Counsellor email"],
    out,
  );
  if (!rows) return [];
  const buildings: (Building & { classCount: number | null })[] = [];
  for (const r of rows) {
    const name = text(r.get("Building"));
    if (!name) continue;
    const code = buildingCodeOf(name);
    if (!code) {
      out.error(sheet, "bad_building_name", { value: name }, r.row);
      continue;
    }
    if (buildings.some((b) => b.code === code)) out.error(sheet, "duplicate_code", { code }, r.row);
    const schedule = text(r.get("Schedule"))?.toUpperCase().replace(/\s/g, "");
    if (schedule !== "A" && schedule !== "B" && schedule !== "A+B") {
      out.error(sheet, "bad_schedule", { value: schedule ?? "", building: name }, r.row);
      continue;
    }
    const bus = text(r.get("Bus students?"))?.toLowerCase();
    if (bus !== "yes" && bus !== "no") out.warn(sheet, "bad_yes_no", { field: "Bus students?", value: bus ?? "" }, r.row);
    const supervisorEmail = email(r.get("Supervisor email"));
    const counsellorEmail = email(r.get("Counsellor email"));
    for (const e of [supervisorEmail, counsellorEmail]) {
      if (e && !EMAIL.test(e)) out.error(sheet, "bad_email", { value: e }, r.row);
    }
    buildings.push({
      code,
      name,
      grades: text(r.get("Grades")) ?? "",
      schedule,
      hasBus: bus === "yes",
      supervisorName: text(r.get("Building supervisor")),
      counsellorName: text(r.get("Social counsellor")),
      cleanerName: text(r.get("Cleaner")),
      supervisorEmail,
      counsellorEmail,
      classCount: toInt(r.get("Classes")),
    });
  }
  if (!buildings.length) out.error(sheet, "empty_sheet", { sheet });
  return buildings;
}

function parseClasses(data: WorkbookData, out: Collector, buildings: Building[]): SchoolClass[] {
  const sheet = SHEETS.classes;
  const rows = readTable(data, sheet, ["Class", "Grade", "Building", "Room", "Schedule", "Students"], ["Class teacher"], out);
  if (!rows) return [];
  const classes: SchoolClass[] = [];
  for (const r of rows) {
    const code = text(r.get("Class"));
    if (!code || /^total\b/i.test(code)) continue;
    if (classes.some((c) => c.code === code)) out.error(sheet, "duplicate_code", { code }, r.row);
    const buildingName = text(r.get("Building")) ?? "";
    const buildingCode = buildingCodeOf(buildingName);
    const building = buildings.find((b) => b.code === buildingCode);
    if (!building) {
      out.error(sheet, "unknown_building", { value: buildingName, class: code }, r.row);
      continue;
    }
    const grade = toInt(r.get("Grade"));
    if (grade === null || grade < 1 || grade > 12) {
      out.error(sheet, "bad_number", { field: `${code} grade`, value: String(r.get("Grade") ?? "") }, r.row);
      continue;
    }
    const schedule = text(r.get("Schedule"))?.toUpperCase();
    if (schedule !== "A" && schedule !== "B") {
      out.error(sheet, "bad_schedule", { value: schedule ?? "", building: code }, r.row);
      continue;
    }
    if (!schedulesOf(building.schedule).includes(schedule)) {
      out.error(
        sheet,
        "class_schedule_mismatch",
        { class: code, schedule, building: building.name, buildingSchedule: building.schedule },
        r.row,
      );
    }
    const studentsRaw = r.get("Students");
    const students = toInt(studentsRaw);
    if (text(studentsRaw) !== null && (students === null || students < 0)) {
      out.warn(sheet, "bad_number", { field: `${code} students`, value: String(studentsRaw) }, r.row);
    }
    classes.push({
      code,
      grade,
      buildingCode: building.code,
      room: text(r.get("Room")),
      schedule,
      students: students !== null && students >= 0 ? students : null,
      classTeacher: text(r.get("Class teacher")),
    });
  }
  if (!classes.length) out.error(sheet, "empty_sheet", { sheet });
  return classes;
}

/** "Dr. Mahmoud Ezzat (acting)" -> "Dr. Mahmoud Ezzat" */
const personName = (value: string) => value.replace(/\s*\((acting|interim)\)\s*$/i, "").trim();

function parseRoles(data: WorkbookData, out: Collector): RoleHolder[] {
  const sheet = SHEETS.roles;
  const rows = readTable(data, sheet, ["Role code", "Person this year", "Email"], [], out);
  if (!rows) return [];
  const holders: RoleHolder[] = [];
  for (const r of rows) {
    const code = text(r.get("Role code"))?.toUpperCase();
    if (!code || !/^[A-Z0-9_]+$/.test(code)) continue;
    if (!isRoleCode(code)) {
      out.error(sheet, "unknown_role", { code }, r.row);
      continue;
    }
    const person = text(r.get("Person this year"));
    const mail = email(r.get("Email"));
    if (!person && !mail) {
      out.warn(sheet, "no_holder", { role: code }, r.row);
      continue;
    }
    if (!mail) {
      out.warn(sheet, "no_email", { role: code, name: person ?? "" }, r.row);
      continue;
    }
    if (!EMAIL.test(mail)) {
      out.error(sheet, "bad_email", { value: mail }, r.row);
      continue;
    }
    holders.push({ roleCode: code, buildingCode: null, name: personName(person ?? mail), email: mail });
  }
  return holders;
}

function buildingHolders(buildings: Building[], out: Collector): RoleHolder[] {
  const holders: RoleHolder[] = [];
  const add = (role: RoleCode, b: Building, name: string | null, mail: string | null) => {
    if (!name && !mail) return;
    if (!mail) {
      out.warn(SHEETS.buildings, "no_email", { role: `${role} ${b.code}`, name: name ?? "" });
      return;
    }
    if (EMAIL.test(mail)) holders.push({ roleCode: role, buildingCode: b.code, name: personName(name ?? mail), email: mail });
  };
  for (const b of buildings) {
    add("BUILDING_SUPERVISOR", b, b.supervisorName, b.supervisorEmail);
    add("SOCIAL_COUNSELLOR", b, b.counsellorName, b.counsellorEmail);
  }
  return holders;
}

function parseTargets(data: WorkbookData, out: Collector): Target[] {
  const sheet = SHEETS.targets;
  const rows = readTable(data, sheet, ["Code", "Target or rule", "Value"], [], out);
  if (!rows) return [];
  const targets: Target[] = [];
  for (const r of rows) {
    const code = text(r.get("Code"))?.toUpperCase();
    if (!code) continue;
    if (targets.some((t) => t.code === code)) out.error(sheet, "duplicate_code", { code }, r.row);
    const raw = r.get("Value");
    const valueText = text(raw);
    if (valueText === null) {
      out.error(sheet, "missing_value", { field: code }, r.row);
      continue;
    }
    const [nameEn, nameAr] = splitBilingual(text(r.get("Target or rule")) ?? code);
    let valueNumber: number | null = null;
    if (!isTargetCode(code)) {
      out.warn(sheet, "unknown_target", { code }, r.row);
      valueNumber = typeof raw === "number" ? raw : null;
    } else if (TARGET_KINDS[code] === "number") {
      valueNumber = typeof raw === "number" ? raw : Number(valueText);
      if (!Number.isFinite(valueNumber)) {
        out.error(sheet, "target_not_number", { code, value: valueText }, r.row);
        continue;
      }
    } else if (TARGET_KINDS[code] === "numberList" && !parseNumberList(valueText)) {
      out.error(sheet, "target_not_number", { code, value: valueText }, r.row);
      continue;
    }
    targets.push({ code, nameEn, nameAr, valueText, valueNumber });
  }
  for (const code of Object.keys(TARGET_KINDS)) {
    if (!targets.some((t) => t.code === code)) out.warn(sheet, "missing_target", { code });
  }
  return targets;
}

const APPLIES: Record<string, RoutineAppliesTo> = { all: "All", a: "A", b: "B", bus: "Bus" };

function parseRoutine(data: WorkbookData, out: Collector, bells: BellEvent[], buildings: Building[]): RoutineItem[] {
  const sheet = SHEETS.routine;
  const rows = readTable(
    data,
    sheet,
    ["Action", "الإجراء", "Event code", "Offset (min)", "Duration (min)", "Applies to", "Recorded in"],
    [],
    out,
  );
  if (!rows) return [];
  const used = new Set<Schedule>(buildings.flatMap((b) => schedulesOf(b.schedule)));
  const items: RoutineItem[] = [];
  for (const r of rows) {
    const actionEn = text(r.get("Action"));
    if (!actionEn) continue;
    const eventCode = text(r.get("Event code"))?.toUpperCase() ?? "";
    const offset = toInt(r.get("Offset (min)")) ?? 0;
    const durationRaw = r.get("Duration (min)");
    const duration = toInt(durationRaw);
    if (duration === null || duration < 0) {
      out.error(sheet, "bad_number", { field: "Duration (min)", value: String(durationRaw ?? "") }, r.row);
      continue;
    }
    const appliesTo = APPLIES[(text(r.get("Applies to")) ?? "").toLowerCase()];
    if (!appliesTo) {
      out.error(sheet, "bad_applies_to", { value: text(r.get("Applies to")) ?? "" }, r.row);
      continue;
    }
    const bell = bells.find((b) => b.code === eventCode);
    if (!bell) {
      out.error(sheet, "routine_unknown_event", { code: eventCode }, r.row);
      continue;
    }
    const needs: Schedule[] = appliesTo === "A" || appliesTo === "B" ? [appliesTo] : [...used];
    for (const s of needs) {
      if (!(s === "A" ? bell.timeA : bell.timeB)) out.warn(sheet, "routine_no_time", { code: eventCode, schedule: s }, r.row);
    }
    items.push({
      order: items.length + 1,
      actionEn,
      actionAr: text(r.get("الإجراء")) ?? "",
      eventCode,
      offsetMinutes: offset,
      durationMinutes: duration,
      appliesTo,
      recordedIn: text(r.get("Recorded in")) ?? "",
    });
  }
  if (!items.length) out.error(sheet, "empty_sheet", { sheet });
  return items;
}

/** "Sun", "Sunday", "الأحد" -> 0 */
const ARABIC_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export function weekdayOf(value: string): number | null {
  const v = value.split(" / ")[0].trim().toLowerCase();
  const i = WEEKDAYS.findIndex((d) => v.length >= 3 && d.startsWith(v));
  if (i >= 0) return i;
  const a = ARABIC_DAYS.findIndex((d) => value.includes(d));
  return a >= 0 ? a : null;
}

/**
 * Sheet Duty Schedules (v0.3): weekly rotas by weekday, e.g. the late-arrival gate duty (LATE_GATE).
 * Optional: older workbooks import with a warning. Each person must hold a role in this workbook.
 */
function parseDuties(data: WorkbookData, out: Collector, year: YearInfo | null, holders: RoleHolder[]): DutyAssignment[] {
  const sheet = SHEETS.duties;
  if (!data.has(sheet)) {
    out.warn(sheet, "no_duty_sheet");
    return [];
  }
  const rows = readTable(data, sheet, ["Duty code", "Day", "Person", "Email"], [], out);
  if (!rows) return [];
  const known = new Map(holders.map((h) => [h.email.toLowerCase(), h.name]));
  const duties: DutyAssignment[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const code = text(r.get("Duty code"))?.toUpperCase() ?? "";
    if (!(DUTY_CODES as readonly string[]).includes(code)) {
      out.error(sheet, "duty_unknown", { code }, r.row);
      continue;
    }
    const dayText = text(r.get("Day")) ?? "";
    const weekday = weekdayOf(dayText);
    if (weekday === null || year?.weekendDays.includes(weekday)) {
      out.error(sheet, "duty_bad_day", { value: dayText }, r.row);
      continue;
    }
    const person = text(r.get("Person"));
    const mail = email(r.get("Email"));
    if (!mail) {
      out.warn(sheet, "no_email", { role: code, name: person ?? "" }, r.row);
      continue;
    }
    if (!known.has(mail)) {
      out.error(sheet, "duty_unknown_person", { email: mail }, r.row);
      continue;
    }
    const key = `${code}|${weekday}|${mail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    duties.push({ duty: code as DutyCode, weekday, name: known.get(mail)!, email: mail });
  }
  if (year) {
    for (let d = 0; d < 7; d++) {
      if (year.weekendDays.includes(d)) continue;
      if (!duties.some((x) => x.duty === "LATE_GATE" && x.weekday === d)) out.warn(sheet, "duty_day_empty", { day: WEEKDAYS[d][0].toUpperCase() + WEEKDAYS[d].slice(1) });
    }
  }
  return duties;
}

/** "Grades 5-8, 10" -> [5, 6, 7, 8, 10]; blank -> [] (all grades); null when it cannot be read. */
export function parseGrades(value: string | null): number[] | null {
  const s = (value ?? "").split(" / ")[0].replace(/grades?|gr\.?/gi, "").trim();
  if (!s || /^all$/i.test(s)) return [];
  const out = new Set<number>();
  for (const part of s.split(/[,;&]/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,2})(?:\s*[-\u2013]\s*(\d{1,2}))?$/.exec(part);
    const from = Number(m?.[1]);
    const to = Number(m?.[2] ?? m?.[1]);
    if (!m || from < 1 || to > 12 || to < from) return null;
    for (let g = from; g <= to; g++) out.add(g);
  }
  return [...out].sort((a, b) => a - b);
}

/** "A; B, C" -> ["A", "B", "C"] */
const list = (value: string | null) => (value ?? "").split(/[;,]/).map((p) => p.trim()).filter(Boolean);
const CODE = /^[A-Z0-9_]{2,12}$/;

/**
 * Sheets Departments, Teachers and Subjects (v0.5), used by the class timetable and lesson
 * attendance. Optional: older workbooks import with a warning and leave the app's lists alone.
 */
function parseAcademics(data: WorkbookData, out: Collector): { departments: Department[]; teachers: Teacher[]; subjects: SchoolSubject[]; holders: RoleHolder[] } {
  const departments: Department[] = [];
  const teachers: Teacher[] = [];
  const subjects: SchoolSubject[] = [];
  const holders: RoleHolder[] = [];
  const result = { departments, teachers, subjects, holders };
  const sheets = [SHEETS.departments, SHEETS.teachers, SHEETS.subjects];
  if (!sheets.some((s) => data.has(s))) {
    out.warn(SHEETS.departments, "no_department_sheets");
    return result;
  }
  const hold = (roleCode: RoleCode, name: string, mail: string) => {
    if (!holders.some((h) => h.roleCode === roleCode && h.email === mail)) holders.push({ roleCode, buildingCode: null, name, email: mail });
  };
  /** The person of a row, when both name and a valid email are there. */
  const person = (sheet: string, label: string, name: string | null, mail: string | null, row: number) => {
    if (!name && !mail) return null;
    if (!mail) out.warn(sheet, "no_email", { role: label, name: name ?? "" }, row);
    else if (!EMAIL.test(mail)) out.error(sheet, "bad_email", { value: mail }, row);
    else return { name: personName(name ?? mail), email: mail };
    return null;
  };

  // One row per head of department; a department with several heads has several rows.
  for (const r of readTable(data, SHEETS.departments, ["Department code", "Department", "Head of department", "Head email"], ["Grades", "Senior leader", "Senior leader email"], out) ?? []) {
    const code = text(r.get("Department code"))?.toUpperCase() ?? "";
    if (!CODE.test(code)) {
      out.error(SHEETS.departments, "bad_code", { value: code }, r.row);
      continue;
    }
    const [nameEn, nameAr] = splitBilingual(text(r.get("Department")) ?? code);
    let d = departments.find((x) => x.code === code);
    if (!d) departments.push((d = { code, nameEn, nameAr, seniorName: null, seniorEmail: null, heads: [] }));
    const senior = person(SHEETS.departments, `VICE_PRINCIPAL ${code}`, text(r.get("Senior leader")), email(r.get("Senior leader email")), r.row);
    if (senior) {
      if (d.seniorEmail && d.seniorEmail !== senior.email) out.error(SHEETS.departments, "two_seniors", { code }, r.row);
      d.seniorName = senior.name;
      d.seniorEmail = senior.email;
      hold("VICE_PRINCIPAL", senior.name, senior.email);
    }
    const head = person(SHEETS.departments, `HOD ${code}`, text(r.get("Head of department")), email(r.get("Head email")), r.row);
    const gradesText = text(r.get("Grades"));
    const grades = parseGrades(gradesText);
    if (!grades) out.error(SHEETS.departments, "bad_grades", { value: gradesText ?? "" }, r.row);
    if (head && grades) {
      const same = d.heads.find((h) => h.email === head.email);
      if (same) out.error(SHEETS.departments, "duplicate_code", { code: `${code} ${head.email}` }, r.row);
      else d.heads.push({ ...head, grades });
      hold("HOD", head.name, head.email);
    }
  }
  for (const d of departments) {
    if (!d.heads.length) out.warn(SHEETS.departments, "no_department_head", { code: d.code });
    if (!d.seniorEmail) out.warn(SHEETS.departments, "no_department_senior", { code: d.code });
  }

  const knownDepartment = (code: string) => departments.some((d) => d.code === code);
  const timetableNames = new Set<string>();
  for (const r of readTable(data, SHEETS.teachers, ["Teacher", "Email", "Department codes"], ["الاسم", "Name in the timetable"], out) ?? []) {
    const p = person(SHEETS.teachers, "TEACHER", text(r.get("Teacher")), email(r.get("Email")), r.row);
    if (!p) continue;
    if (teachers.some((t) => t.email === p.email)) {
      out.error(SHEETS.teachers, "duplicate_code", { code: p.email }, r.row);
      continue;
    }
    const codes = [...new Set(list(text(r.get("Department codes"))).map((c) => c.toUpperCase()))];
    for (const c of codes.filter((c) => !knownDepartment(c))) out.error(SHEETS.teachers, "unknown_department", { code: c, name: p.name }, r.row);
    if (!codes.length) out.warn(SHEETS.teachers, "teacher_no_department", { name: p.name }, r.row);
    const timetableName = text(r.get("Name in the timetable")) ?? "";
    const key = (timetableName || p.name).toLowerCase();
    if (timetableNames.has(key)) out.error(SHEETS.teachers, "duplicate_code", { code: timetableName || p.name }, r.row);
    timetableNames.add(key);
    teachers.push({ name: p.name, nameAr: text(r.get("الاسم")) ?? "", email: p.email, departments: codes, timetableName });
    hold("TEACHER", p.name, p.email);
  }

  const subjectNames = new Map<string, string>();
  for (const r of readTable(data, SHEETS.subjects, ["Subject code", "Subject", "Department code"], ["Names in the timetable"], out) ?? []) {
    const code = text(r.get("Subject code"))?.toUpperCase() ?? "";
    if (!CODE.test(code)) {
      out.error(SHEETS.subjects, "bad_code", { value: code }, r.row);
      continue;
    }
    if (subjects.some((s) => s.code === code)) {
      out.error(SHEETS.subjects, "duplicate_code", { code }, r.row);
      continue;
    }
    const departmentCode = text(r.get("Department code"))?.toUpperCase() ?? "";
    const [nameEn, nameAr] = splitBilingual(text(r.get("Subject")) ?? code);
    if (!knownDepartment(departmentCode)) out.error(SHEETS.subjects, "unknown_department", { code: departmentCode, name: nameEn }, r.row);
    // Timetable names may contain commas, so only semicolons separate them.
    const names = (text(r.get("Names in the timetable")) ?? "").split(";").map((n) => n.trim()).filter(Boolean);
    for (const n of names) {
      const other = subjectNames.get(n.toLowerCase());
      if (other) out.error(SHEETS.subjects, "subject_name_twice", { name: n, code, other }, r.row);
      subjectNames.set(n.toLowerCase(), code);
    }
    subjects.push({ code, nameEn, nameAr, departmentCode, timetableNames: names });
  }
  return result;
}

/** The same email with different names keeps the first name and warns. */
function mergeHolders(holders: RoleHolder[], out: Collector): RoleHolder[] {
  const names = new Map<string, string>();
  return holders.map((h) => {
    const known = names.get(h.email);
    if (known === undefined) names.set(h.email, h.name);
    else if (known !== h.name) out.warn(SHEETS.roles, "name_conflict", { email: h.email, name: known, other: h.name });
    return { ...h, name: known ?? h.name };
  });
}

// ---------------------------------------------------------------------------

export function parseYearSetup(data: WorkbookData): ParseResult {
  const out = new Collector();
  const year = parseYear(data, out);
  const calendar = parseCalendar(data, out, year);
  const bells = parseBells(data, out);
  const buildingsWithCount = parseBuildings(data, out);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drop the class count
  const buildings: Building[] = buildingsWithCount.map(({ classCount: _c, ...b }) => b);
  const classes = parseClasses(data, out, buildings);
  const targets = parseTargets(data, out);
  const routine = parseRoutine(data, out, bells, buildings);
  const academics = parseAcademics(data, out);
  const holders = mergeHolders([...parseRoles(data, out), ...buildingHolders(buildings, out), ...academics.holders], out);
  const duties = parseDuties(data, out, year, holders);

  for (const b of buildingsWithCount) {
    const counted = classes.filter((c) => c.buildingCode === b.code).length;
    if (!counted) out.warn(SHEETS.classes, "no_classes", { building: b.name });
    else if (b.classCount !== null && b.classCount !== counted) {
      out.warn(SHEETS.buildings, "class_count_differ", { building: b.name, workbook: b.classCount, counted });
    }
  }

  if (year?.schoolDays != null && year.weekendDays.length) {
    const counted = countSchoolDays(year.firstDay, year.lastDay, year.weekendDays, calendar);
    if (counted !== year.schoolDays) {
      out.warn(SHEETS.year, "school_days_differ", { workbook: year.schoolDays, counted });
    }
  }

  const setup =
    out.hasErrors || !year ? null : { year, calendar, bells, buildings, classes, targets, routine, holders, duties, departments: academics.departments, teachers: academics.teachers, subjects: academics.subjects };
  return { setup, issues: out.issues };
}

/** Reads the uploaded file; any reading failure becomes one error. */
export function readYearSetup(bytes: Uint8Array): ParseResult {
  try {
    return parseYearSetup(readWorkbook(bytes));
  } catch (e) {
    if (e instanceof WorkbookReadError) {
      return { setup: null, issues: [{ level: "error", sheet: "", code: "not_xlsx" }] };
    }
    throw e;
  }
}
