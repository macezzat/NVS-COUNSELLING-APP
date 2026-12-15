import type { RoleCode } from "@/lib/auth/permissions";
import type { BuildingSchedule, Schedule } from "@/lib/time/bell";

/** One problem found in the workbook. Errors stop the import; warnings are shown only. */
export interface Issue {
  level: "error" | "warning";
  sheet: string;
  row?: number;
  /** Message key in the dictionaries (setup.issues.<code>). */
  code: string;
  params?: Record<string, string | number>;
}

export interface YearInfo {
  name: string;
  adminReturn: string;
  staffReturn: string;
  firstDay: string;
  t1Start: string;
  t1End: string;
  t2Start: string;
  t2End: string;
  lastDay: string;
  staffLast: string;
  /** 0 = Sunday ... 6 = Saturday */
  weekendDays: number[];
  /** As written in the workbook (checked against the app's own count). */
  schoolDays: number | null;
}

export interface CalendarEntry {
  from: string;
  to: string;
  nameEn: string;
  nameAr: string;
  /** As written in the workbook, e.g. "School holiday", "Public holiday". */
  kind: string;
  /** No school on these days (the type contains "holiday"). */
  noSchool: boolean;
}

export interface BellEvent {
  code: string;
  nameEn: string;
  nameAr: string;
  /** "HH:MM"; null when the event does not exist in that schedule. */
  timeA: string | null;
  timeB: string | null;
}

export interface Building {
  /** "B2" for "Building 2". */
  code: string;
  name: string;
  grades: string;
  schedule: BuildingSchedule;
  hasBus: boolean;
  supervisorName: string | null;
  counsellorName: string | null;
  cleanerName: string | null;
  supervisorEmail: string | null;
  counsellorEmail: string | null;
}

export interface SchoolClass {
  code: string;
  grade: number;
  buildingCode: string;
  room: string | null;
  schedule: Schedule;
  students: number | null;
  classTeacher: string | null;
}

export interface Target {
  code: string;
  nameEn: string;
  nameAr: string;
  valueText: string;
  valueNumber: number | null;
}

export type RoutineAppliesTo = "All" | "A" | "B" | "Bus";

export interface RoutineItem {
  order: number;
  actionEn: string;
  actionAr: string;
  eventCode: string;
  offsetMinutes: number;
  durationMinutes: number;
  appliesTo: RoutineAppliesTo;
  recordedIn: string;
}

/** A person and the role they hold this year (from Roles, or Buildings for supervisors and counsellors). */
export interface RoleHolder {
  roleCode: RoleCode;
  buildingCode: string | null;
  name: string;
  email: string;
}

/** Duties held by weekday, from sheet Duty Schedules (v0.3). */
export const DUTY_CODES = ["LATE_GATE", "EARLY_LEAVE"] as const;
export type DutyCode = (typeof DUTY_CODES)[number];

export interface DutyAssignment {
  duty: DutyCode;
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
  name: string;
  email: string;
}

/** A subject department (sheet Departments, v0.5) with its heads and its senior leader (vice principal). */
export interface Department {
  code: string;
  nameEn: string;
  nameAr: string;
  seniorName: string | null;
  seniorEmail: string | null;
  /** Several heads are possible, each with their grades; no grades = all grades. */
  heads: { name: string; email: string; grades: number[] }[];
}

/** Sheet Teachers (v0.5). */
export interface Teacher {
  name: string;
  nameAr: string;
  email: string;
  /** Department codes. */
  departments: string[];
  /** The name as written in the class timetable (aSc); empty = the same as `name`. */
  timetableName: string;
}

/** Sheet Subjects (v0.5). */
export interface SchoolSubject {
  code: string;
  nameEn: string;
  nameAr: string;
  departmentCode: string;
  /** The subject's names in the class timetable. */
  timetableNames: string[];
}

export interface YearSetup {
  year: YearInfo;
  calendar: CalendarEntry[];
  bells: BellEvent[];
  buildings: Building[];
  classes: SchoolClass[];
  targets: Target[];
  routine: RoutineItem[];
  holders: RoleHolder[];
  /** Weekly duty rotas; empty when the workbook has no Duty Schedules sheet (v0.1, v0.2). */
  duties: DutyAssignment[];
  /** Departments, teachers and subjects; empty when the workbook has no such sheets (before v0.5). */
  departments: Department[];
  teachers: Teacher[];
  subjects: SchoolSubject[];
}

export interface ParseResult {
  /** Null when errors prevented building a usable setup. */
  setup: YearSetup | null;
  issues: Issue[];
}
