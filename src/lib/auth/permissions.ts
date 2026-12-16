/**
 * Who may do what. One table, checked on the server for every page, action and route.
 * Roles come from the yearly role assignments (sheet Roles); a role with a building
 * scope applies to that building only, a role without one is school-wide.
 */

export type RoleCode =
  | "PRINCIPAL"
  | "HEAD_SCO"
  | "UNIT_OWNER_045"
  | "HR_HEAD"
  | "EXEC_SEC"
  | "SUBSTITUTIONS"
  | "COVER_1"
  | "COVER_2"
  | "COVER_3"
  | "ATT_CHECKER"
  | "CALL_SAMPLER"
  | "BUS_COLLECTOR"
  | "SAFETY_CHECKER"
  | "REGISTRATION"
  | "CLASSERA_ADMIN"
  | "TIMETABLER"
  | "DUTY_COORD"
  | "BUILDING_SUPERVISOR"
  | "SOCIAL_COUNSELLOR"
  | "TEACHER"
  | "RECEPTION"
  | "NURSE"
  | "CLINIC_HEAD"
  | "HOD"
  | "VICE_PRINCIPAL";

export type Action =
  /** Add, deactivate staff and assign roles. */
  | "staff.manage"
  /** Read the audit log. */
  | "audit.read"
  /** Read a building's supervision records (reports, forms, attendance). */
  | "building.read"
  /** Create and change a building's supervision records. */
  | "building.write"
  /** Take the morning register for a building (bus check, registers, excused absences, late arrivals). */
  | "attendance.take"
  /** See a building's registers, late arrivals and attendance figures. */
  | "attendance.read"
  /** Attendance checker: every class at 8:00, corrections of past days, report to the Head of Office. */
  | "attendance.check"
  /** Bus roster collector: confirm each building's bus check (task 20). */
  | "bus.confirm"
  /** Open the documents uploaded for excused absences (medical reports and similar). */
  | "absencedocs.read"
  /** Read the parent contact log and call list of a building (04.5-FRM-02). */
  | "contacts.read"
  /** Log parent calls and other contacts (task 23). */
  | "contacts.write"
  /** Read attendance follow-up cases (task 24). */
  | "followup.read"
  /** Act on and close attendance follow-up cases. */
  | "followup.write"
  /** Record attendance in the lessons on one's own timetable, or in a lesson being covered. */
  | "lessons.take"
  /** See a building's lesson attendance and the students missing from a lesson. */
  | "lessons.read"
  /** Record what was found out about a student missing from a lesson. */
  | "lessons.check"
  /** Read one's own departments: lessons not recorded, warnings, and lateness marks to approve. */
  | "department.read"
  /** Read every warning about lessons not recorded, and cancel one with a reason. */
  | "warnings.read"
  /** HR: read warnings of levels 3 and 4 and record the final action. */
  | "warnings.hr"
  /** Import the class timetable. */
  | "timetable.manage"
  /** Read the confidential Student Follow-up Register (never exported). */
  | "confidential.read"
  /** Write in the confidential Student Follow-up Register. */
  | "confidential.write"
  /** Import the Annual Setup Workbook and make a year the current year. */
  | "setup.import"
  /** See every building's tasks, states and alerts (control engine). */
  | "control.overview"
  /** Record a supervisor's absence and assign cover (task 39). */
  | "cover.manage"
  /** Upload the student workbook (00-FRM-06) and change students, guardians and bus routes. */
  | "students.manage"
  /** See students (names, classes, bus) of a building. */
  | "students.read"
  /** See guardians' names, phone numbers and who may collect a student. */
  | "guardians.read";

export interface RoleGrant {
  code: RoleCode;
  /** Building code such as "B7"; null = school-wide. */
  buildingCode: string | null;
}

export interface Subject {
  active: boolean;
  roles: RoleGrant[];
}

/** Actions each role grants. Building-scoped grants apply only inside their building. */
export const ROLE_ACTIONS: Record<RoleCode, readonly Action[]> = {
  PRINCIPAL: [
    "building.read",
    "staff.manage",
    "audit.read",
    "setup.import",
    "control.overview",
    "students.read", "guardians.read",
    "attendance.read", "absencedocs.read",
    "contacts.read", "followup.read",
    "lessons.read", "warnings.read",
  ],
  HEAD_SCO: [
    "building.read",
    "building.write",
    "attendance.take",
    "confidential.read",
    "confidential.write",
    "staff.manage",
    "audit.read",
    "setup.import",
    "control.overview",
    "cover.manage",
    "students.read", "guardians.read",
    "attendance.read", "attendance.check", "absencedocs.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check", "timetable.manage", "warnings.read",
  ],
  CLASSERA_ADMIN: ["staff.manage", "setup.import", "students.manage", "students.read", "guardians.read", "timetable.manage"],
  BUILDING_SUPERVISOR: [
    "building.read",
    "building.write",
    "attendance.take",
    "confidential.read",
    "confidential.write",
    "students.read", "guardians.read",
    "attendance.read", "absencedocs.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check",
  ],
  // Cover staff act for an absent supervisor; their building comes from the cover assignment.
  COVER_1: [
    "building.read", "building.write", "attendance.take", "attendance.read", "students.read", "guardians.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check",
  ],
  COVER_2: [
    "building.read", "building.write", "attendance.take", "attendance.read", "students.read", "guardians.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check",
  ],
  COVER_3: [
    "building.read", "building.write", "attendance.take", "attendance.read", "students.read", "guardians.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check",
  ],
  SOCIAL_COUNSELLOR: [
    "building.read",
    "confidential.read",
    "confidential.write",
    "students.read", "guardians.read",
    "attendance.read", "absencedocs.read",
    "contacts.read", "contacts.write", "followup.read", "followup.write",
    "lessons.read", "lessons.check",
  ],
  ATT_CHECKER: ["attendance.read", "attendance.check", "absencedocs.read", "students.read"],
  // The checks below get their own narrow screens in later steps.
  CALL_SAMPLER: [],
  BUS_COLLECTOR: ["bus.confirm", "students.read"],
  SAFETY_CHECKER: [],
  HR_HEAD: ["warnings.hr"],
  UNIT_OWNER_045: [],
  EXEC_SEC: [],
  SUBSTITUTIONS: ["cover.manage"],
  REGISTRATION: ["students.manage", "students.read", "guardians.read"],
  TIMETABLER: ["timetable.manage"],
  DUTY_COORD: [],
  TEACHER: ["lessons.take"],
  // Which departments: the sheet Departments of the year setup (app.heads_department, app.leads_department).
  HOD: ["department.read"],
  VICE_PRINCIPAL: ["department.read"],
  RECEPTION: ["students.read", "guardians.read"],
  // Only the documents of excused absences (the students they concern), decided 15 Dec 2026.
  NURSE: ["absencedocs.read"],
  CLINIC_HEAD: ["absencedocs.read"],
};

export const ROLE_CODES = Object.keys(ROLE_ACTIONS) as RoleCode[];

export const isRoleCode = (value: string): value is RoleCode => value in ROLE_ACTIONS;

/**
 * Whether the subject may perform the action. Pass `buildingCode` for anything that
 * belongs to one building; leave it out for school-wide actions (then only school-wide
 * grants count).
 */
export function can(subject: Subject, action: Action, target: { buildingCode?: string } = {}): boolean {
  if (!subject.active) return false;
  return subject.roles.some((grant) => {
    if (!ROLE_ACTIONS[grant.code]?.includes(action)) return false;
    if (grant.buildingCode === null) return true;
    return target.buildingCode !== undefined && target.buildingCode === grant.buildingCode;
  });
}

/** Buildings the subject may act on for an action: "all", or a list of building codes. */
export function buildingsFor(subject: Subject, action: Action): "all" | string[] {
  if (!subject.active) return [];
  const grants = subject.roles.filter((g) => ROLE_ACTIONS[g.code]?.includes(action));
  if (grants.some((g) => g.buildingCode === null)) return "all";
  return [...new Set(grants.map((g) => g.buildingCode as string))];
}
