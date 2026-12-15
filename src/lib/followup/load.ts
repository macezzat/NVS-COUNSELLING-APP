import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadRegisterDay, type RosterStudent } from "@/lib/attendance/load";
import { buildingsFor, can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { callState, type CallState, daysInARow, type Mark } from "./rules";

type Client = SupabaseClient<Database>;

/** Buildings whose parent contacts and follow-up cases the person sees (the access rules check again). */
export function followupBuildings(user: CurrentUser, setup: YearSetup) {
  const allowed = buildingsFor(user, "contacts.read");
  return setup.buildings.filter((b) => allowed === "all" || allowed.includes(b.code));
}
export const writesContacts = (user: CurrentUser, building: string) => can(user, "contacts.write", { buildingCode: building });
export const classesOf = (setup: YearSetup, building: string) => setup.classes.filter((c) => c.buildingCode === building).map((c) => c.code);

export interface GuardianLine {
  id: string;
  name: string;
  relation: string;
  phone: string;
}

/** Guardians by student id, in the order of the student's record. */
export async function loadGuardians(supabase: Client, studentIds: string[]): Promise<Map<string, GuardianLine[]>> {
  const out = new Map<string, GuardianLine[]>();
  if (!studentIds.length) return out;
  const { data, error } = await supabase
    .from("student_guardians")
    .select("student_id, guardian_id, relation, position, guardians(name, phone)")
    .in("student_id", studentIds)
    .order("position");
  if (error) throw new Error(`Guardians could not be read: ${error.message}`);
  for (const g of data ?? []) {
    if (!g.guardians) continue;
    out.set(g.student_id, [...(out.get(g.student_id) ?? []), { id: g.guardian_id, name: g.guardians.name, relation: g.relation, phone: g.guardians.phone }]);
  }
  return out;
}

/** Marks other than Present from completed registers this year, by student id. */
export async function loadMarks(supabase: Client, yearId: string, studentIds: string[]): Promise<Map<string, Mark[]>> {
  const out = new Map<string, Mark[]>();
  if (!studentIds.length) return out;
  const rows = await allRows((from, to) =>
    supabase
      .from("attendance_entries")
      .select("student_id, status, attendance_registers!inner(on_date, academic_year_id, completed_at)")
      .eq("attendance_registers.academic_year_id", yearId)
      .not("attendance_registers.completed_at", "is", null)
      .in("student_id", studentIds)
      .neq("status", "present")
      .order("id")
      .range(from, to),
  );
  for (const r of rows) out.set(r.student_id, [...(out.get(r.student_id) ?? []), { date: r.attendance_registers.on_date, status: r.status }]);
  return out;
}

/** The marks of one student, by student number. */
export async function loadMarksOf(supabase: Client, yearId: string, studentNo: string): Promise<Mark[]> {
  const { data } = await supabase.from("students").select("id").eq("student_no", studentNo).maybeSingle();
  return data ? ((await loadMarks(supabase, yearId, [data.id])).get(data.id) ?? []) : [];
}

const CONTACT_COLUMNS =
  "id, student_id, on_date, at_time, direction, guardian_id, person, channel, reason, outcome, given_reason, summary, action_needed, action_taken, counsellor_informed, followup_on, followup_result, status, by_counsellor, recorded_at, cancelled_at, cancel_reason, students!inner(student_no, name_en, name_ar, student_enrolments!inner(class_code, academic_year_id))";

export interface ContactFilter {
  classes?: string[];
  from?: string;
  to?: string;
  reason?: string;
  openOnly?: boolean;
  studentNo?: string;
}

/** Contacts of the log, newest first. Cancelled ones stay in the list, marked. */
export async function loadContacts(supabase: Client, yearId: string, f: ContactFilter) {
  const rows = await allRows((a, b) => {
    let q = supabase.from("parent_contacts").select(CONTACT_COLUMNS).eq("academic_year_id", yearId).eq("students.student_enrolments.academic_year_id", yearId);
    if (f.classes) q = q.in("students.student_enrolments.class_code", f.classes);
    if (f.from) q = q.gte("on_date", f.from);
    if (f.to) q = q.lte("on_date", f.to);
    if (f.reason) q = q.eq("reason", f.reason);
    if (f.openOnly) q = q.eq("status", "open");
    if (f.studentNo) q = q.eq("students.student_no", f.studentNo);
    return q.order("on_date", { ascending: false }).order("at_time", { ascending: false }).order("id").range(a, b);
  });
  return rows.map(({ students, ...c }) => ({
    ...c,
    at_time: c.at_time.slice(0, 5),
    student: { no: students.student_no, nameEn: students.name_en, nameAr: students.name_ar, classCode: students.student_enrolments[0]?.class_code ?? "" },
  }));
}
export type Contact = Awaited<ReturnType<typeof loadContacts>>[number];

export interface CallLine {
  student: RosterStudent;
  guardians: GuardianLine[];
  attempts: Contact[];
  state: CallState;
  /** Days absent in a row, today included. */
  inARow: number;
}

/** The call list of a building: every student marked Absent on the date. */
export async function loadCallList(supabase: Client, yearId: string, setup: YearSetup, building: string, date: string) {
  const classes = classesOf(setup, building);
  const day = await loadRegisterDay(supabase, yearId, classes, date);
  const absent = day.students.filter((s) => day.entries.get(s.id)?.status === "absent");
  const ids = absent.map((s) => s.id);
  const [guardians, marks, contacts] = await Promise.all([
    loadGuardians(supabase, ids),
    loadMarks(supabase, yearId, ids),
    ids.length ? loadContacts(supabase, yearId, { classes, from: date, to: date }) : [],
  ]);
  const lines = absent.map((student): CallLine => {
    const g = guardians.get(student.id) ?? [];
    const attempts = contacts.filter((c) => c.student_id === student.id && !c.cancelled_at && c.reason === "absence");
    // Today's register may still be open: today counts from its mark.
    const earlier = (marks.get(student.id) ?? []).filter((m) => m.date < date);
    return {
      student,
      guardians: g,
      attempts,
      state: callState(g.map((x) => x.id), attempts.map((a) => ({ guardianId: a.guardian_id, outcome: a.outcome, reason: a.reason }))),
      inARow: daysInARow([...earlier, { date, status: "absent" }], date, (d) => isTeachingDay(d, setup), setup.year.firstDay),
    };
  });
  const withStudents = new Set(day.students.map((s) => s.classCode));
  return {
    lines,
    excused: day.students.filter((s) => day.entries.get(s.id)?.status === "excused"),
    openClasses: classes.filter((c) => withStudents.has(c) && !day.registers.get(c)?.completedAt),
  };
}

/** Students still to call today, by building (listed in the 8:20 and 8:30 alerts, task 23). */
export async function openCalls(buildings: string[]): Promise<Map<string, RosterStudent[]>> {
  const current = await currentSetup();
  if (!current || !buildings.length) return new Map();
  const supabase = await createClient();
  const lists = await Promise.all(buildings.map((b) => loadCallList(supabase, current.yearId, current.setup, b, isoToday())));
  return new Map(buildings.map((b, i) => [b, lists[i].lines.filter((l) => l.state === "open").map((l) => l.student)]));
}

const CASE_COLUMNS =
  "id, student_id, kind, reached, term, reached_on, opened_at, holds, status, supervisor_contact_at, counsellor_contact_at, done_at, outcome, closed_at, students!inner(student_no, name_en, name_ar, student_enrolments!inner(class_code, academic_year_id))";

/** Follow-up cases, newest first; withdrawn ones are left out unless asked for by id. */
export async function loadCaseList(supabase: Client, yearId: string, f: { classes?: string[]; studentNo?: string; id?: string }) {
  const rows = await allRows((a, b) => {
    let q = supabase.from("followup_cases").select(CASE_COLUMNS).eq("academic_year_id", yearId).eq("students.student_enrolments.academic_year_id", yearId);
    if (f.id) q = q.eq("id", f.id);
    else q = q.neq("status", "withdrawn");
    if (f.classes) q = q.in("students.student_enrolments.class_code", f.classes);
    if (f.studentNo) q = q.eq("students.student_no", f.studentNo);
    return q.order("opened_at", { ascending: false }).order("id").range(a, b);
  });
  return rows.map(({ students, ...c }) => ({
    ...c,
    student: { no: students.student_no, nameEn: students.name_en, nameAr: students.name_ar, classCode: students.student_enrolments[0]?.class_code ?? "" },
  }));
}
export type FollowUpCase = Awaited<ReturnType<typeof loadCaseList>>[number];

/** One case with the student's marks, the contacts made since the limit was reached and the actions. */
export async function loadCase(supabase: Client, yearId: string, id: string) {
  const [found] = await loadCaseList(supabase, yearId, { id });
  if (!found) return null;
  const [marks, contacts, { data: actions }] = await Promise.all([
    loadMarks(supabase, yearId, [found.student_id]),
    loadContacts(supabase, yearId, { studentNo: found.student.no, from: found.reached_on }),
    supabase.from("followup_actions").select("id, kind, note, added_at").eq("case_id", id).order("added_at"),
  ]);
  return {
    case: found,
    marks: marks.get(found.student_id) ?? [],
    contacts: contacts.filter((c) => c.reason === "absence" || c.reason === "lateness"),
    actions: actions ?? [],
  };
}
