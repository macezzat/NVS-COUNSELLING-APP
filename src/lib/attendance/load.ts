import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildingsFor, can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { bellTable } from "@/lib/control/engine";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { eventTime, schedulesOf, type BuildingSchedule } from "@/lib/time/bell";
import { schoolToday } from "@/lib/time/school-date";

type Client = SupabaseClient<Database>;

export interface RosterStudent {
  /** Database id: used in forms and document paths. */
  id: string;
  no: string;
  nameEn: string;
  nameAr: string;
  classCode: string;
  bus: boolean;
  routeCode: string | null;
}

export interface Entry {
  studentId: string;
  classCode: string;
  status: string;
  excuseReason: string | null;
  documentId: string | null;
  changeReason: string | null;
  /** "07:42" for a late arrival. */
  arrivedAt: string | null;
}

export interface RegisterDay {
  students: RosterStudent[];
  /** By class code; a class without a row has not been started. */
  registers: Map<string, { id: string; completedAt: string | null }>;
  /** By student id. */
  entries: Map<string, Entry>;
}

/** Students of these classes on a date, as the access rules allow. */
export async function loadRoster(supabase: Client, yearId: string, classes: string[], date: string): Promise<RosterStudent[]> {
  if (!classes.length) return [];
  const rows = await allRows((from, to) =>
    supabase
      .from("student_enrolments")
      .select("student_id, class_code, bus, route_code, status, left_on, students!inner(student_no, name_en, name_ar)")
      .eq("academic_year_id", yearId)
      .in("class_code", classes)
      .order("student_id")
      .range(from, to),
  );
  return rows
    .filter((r) => r.status === "enrolled" || (r.left_on !== null && r.left_on > date))
    .map((r) => ({
      id: r.student_id,
      no: r.students.student_no,
      nameEn: r.students.name_en,
      nameAr: r.students.name_ar,
      classCode: r.class_code,
      bus: r.bus && r.status === "enrolled",
      routeCode: r.route_code,
    }))
    .sort((a, b) => a.classCode.localeCompare(b.classCode, "en", { numeric: true }) || a.nameEn.localeCompare(b.nameEn));
}

/** Registers and marks of these classes on one date. */
export async function loadRegisterDay(supabase: Client, yearId: string, classes: string[], date: string): Promise<RegisterDay> {
  const students = await loadRoster(supabase, yearId, classes, date);
  if (!classes.length) return { students, registers: new Map(), entries: new Map() };
  const { data: registers, error } = await supabase
    .from("attendance_registers")
    .select("id, class_code, completed_at")
    .eq("academic_year_id", yearId)
    .eq("on_date", date)
    .in("class_code", classes);
  if (error) throw new Error(`Registers could not be read: ${error.message}`);
  const entries = await allRows((from, to) =>
    supabase
      .from("attendance_entries")
      .select("student_id, status, excuse_reason, document_id, change_reason, late_arrivals(arrived_at), attendance_registers!inner(class_code, on_date, academic_year_id)")
      .eq("attendance_registers.academic_year_id", yearId)
      .eq("attendance_registers.on_date", date)
      .in("attendance_registers.class_code", classes)
      .order("id")
      .range(from, to),
  );
  return {
    students,
    registers: new Map((registers ?? []).map((r) => [r.class_code, { id: r.id, completedAt: r.completed_at }])),
    entries: new Map(
      entries.map((e) => [
        e.student_id,
        {
          studentId: e.student_id,
          classCode: e.attendance_registers.class_code,
          status: e.status,
          excuseReason: e.excuse_reason,
          documentId: e.document_id,
          changeReason: e.change_reason,
          arrivedAt: e.late_arrivals?.arrived_at.slice(0, 5) ?? null,
        },
      ]),
    ),
  };
}

export async function loadProgress(supabase: Client, date: string) {
  const { data, error } = await supabase.rpc("attendance_progress", { p_date: date });
  if (error) throw new Error(`Attendance progress could not be read: ${error.message}`);
  return data ?? [];
}

/** Earliest time of a bell event for a building, or null when the school year has no such event. */
export function eventFor(setup: YearSetup, code: string, schedule: BuildingSchedule): number | null {
  const table = bellTable(setup.bells);
  if (!table[code]) return null;
  const times = schedulesOf(schedule).map((s) => eventTime(table, code, s)).filter((t): t is number => t !== null);
  return times.length ? Math.min(...times) : null;
}

/** Buildings whose attendance the person may see, and whether they may write it. */
export const attendanceAccess = (user: CurrentUser) => {
  const check = can(user, "attendance.check");
  const lists = [buildingsFor(user, "attendance.read"), buildingsFor(user, "attendance.take")];
  return {
    sees: (code: string) => check || lists.some((l) => l === "all" || l.includes(code)),
    any: check || lists.some((l) => l === "all" || l.length > 0),
    schoolWide: check || can(user, "attendance.read"),
    takes: (code: string) => can(user, "attendance.take", { buildingCode: code }),
    corrects: (code: string) => check || can(user, "attendance.take", { buildingCode: code }),
  };
};

/** On the late-arrival gate duty rota today (00-FRM-03 sheet Duty Schedules)? */
export const onGateDuty = cache(async (user: CurrentUser): Promise<boolean> => {
  const current = await currentSetup();
  if (!current) return false;
  const supabase = await createClient();
  const { data } = await supabase
    .from("duty_assignments")
    .select("id")
    .eq("academic_year_id", current.yearId)
    .eq("duty", "LATE_GATE")
    .eq("weekday", schoolToday().getUTCDay())
    .eq("staff_id", user.id)
    .limit(1);
  return !!data?.length;
});

/** Classes with students whose register is not complete today (listed in the 8:00 alert, task 22). */
export async function openClasses(buildings: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const current = await currentSetup();
  if (!current || !buildings.length) return out;
  const supabase = await createClient();
  const today = isoToday();
  const classes = current.setup.classes.filter((c) => buildings.includes(c.buildingCode));
  const day = await loadRegisterDay(supabase, current.yearId, classes.map((c) => c.code), today);
  const withStudents = new Set(day.students.map((s) => s.classCode));
  for (const c of classes) {
    if (withStudents.has(c.code) && !day.registers.get(c.code)?.completedAt) {
      out.set(c.buildingCode, [...(out.get(c.buildingCode) ?? []), c.code]);
    }
  }
  return out;
}
