import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RoleCode } from "@/lib/auth/permissions";
import type { Database } from "@/lib/supabase/types";
import type { BuildingSchedule, Schedule } from "@/lib/time/bell";
import type { DutyCode, RoutineAppliesTo, YearSetup } from "./types";

type Client = SupabaseClient<Database>;
const clock = (t: string | null) => (t ? t.slice(0, 5) : null);

export type YearRow = Database["public"]["Tables"]["academic_years"]["Row"];

/**
 * A year's setup as stored in the app, in the same shape the workbook parser returns.
 * Role holders are the year's open role assignments on `today`; they need read access to the
 * staff list (staff.manage), otherwise the list is empty.
 */
export async function loadYearSetup(supabase: Client, year: YearRow, today: string): Promise<YearSetup> {
  const id = year.id;
  const [calendar, bells, buildings, classes, targets, routine, holders, duties, departments, teachers, subjects] = await Promise.all([
    supabase.from("calendar_entries").select("*").eq("academic_year_id", id).order("starts_on"),
    supabase.from("bell_events").select("*").eq("academic_year_id", id).order("time_a", { nullsFirst: false }),
    supabase.from("buildings").select("*").eq("academic_year_id", id).order("code"),
    supabase.from("classes").select("*").eq("academic_year_id", id).order("grade").order("code"),
    supabase.from("targets").select("*").eq("academic_year_id", id).order("code"),
    supabase.from("routine_items").select("*").eq("academic_year_id", id).order("position"),
    supabase
      .from("role_assignments")
      .select("role_code, building_code, ends_on, staff(email, name_en)")
      .eq("academic_year_id", id)
      .or(`ends_on.is.null,ends_on.gte.${today}`),
    supabase.from("duty_assignments").select("duty, weekday, staff(email, name_en)").eq("academic_year_id", id).order("duty").order("weekday"),
    supabase
      .from("departments")
      .select("code, name_en, name_ar, staff!departments_senior_staff_id_fkey(email, name_en), department_heads(grades, staff(email, name_en))")
      .eq("academic_year_id", id)
      .order("code"),
    supabase.from("teachers").select("departments, timetable_name, staff(email, name_en, name_ar)").eq("academic_year_id", id),
    supabase.from("subjects").select("*").eq("academic_year_id", id).order("code"),
  ]);
  const fail = [calendar, bells, buildings, classes, targets, routine, holders, duties, departments, teachers, subjects].find((r) => r.error);
  if (fail?.error) throw new Error(`Could not read the year setup: ${fail.error.message}`);

  return {
    year: {
      name: year.name,
      adminReturn: year.admin_return ?? "",
      staffReturn: year.staff_return,
      firstDay: year.first_day,
      t1Start: year.t1_start ?? "",
      t1End: year.t1_end ?? "",
      t2Start: year.t2_start ?? "",
      t2End: year.t2_end ?? "",
      lastDay: year.last_day,
      staffLast: year.staff_last ?? "",
      weekendDays: year.weekend_days,
      schoolDays: year.school_days,
    },
    calendar: (calendar.data ?? []).map((e) => ({
      from: e.starts_on,
      to: e.ends_on,
      nameEn: e.name_en,
      nameAr: e.name_ar,
      kind: e.kind,
      noSchool: e.no_school,
    })),
    bells: (bells.data ?? []).map((b) => ({
      code: b.code,
      nameEn: b.name_en,
      nameAr: b.name_ar,
      timeA: clock(b.time_a),
      timeB: clock(b.time_b),
    })),
    buildings: (buildings.data ?? []).map((b) => ({
      code: b.code,
      name: b.name,
      grades: b.grades,
      schedule: b.schedule as BuildingSchedule,
      hasBus: b.has_bus,
      supervisorName: b.supervisor_name,
      counsellorName: b.counsellor_name,
      cleanerName: b.cleaner_name,
      supervisorEmail: null,
      counsellorEmail: null,
    })),
    classes: (classes.data ?? []).map((c) => ({
      code: c.code,
      grade: c.grade,
      buildingCode: c.building_code,
      room: c.room,
      schedule: c.schedule as Schedule,
      students: c.students,
      classTeacher: c.class_teacher,
    })),
    targets: (targets.data ?? []).map((t) => ({
      code: t.code,
      nameEn: t.name_en,
      nameAr: t.name_ar,
      valueText: t.value_text,
      valueNumber: t.value_number === null ? null : Number(t.value_number),
    })),
    routine: (routine.data ?? []).map((r) => ({
      order: r.position,
      actionEn: r.action_en,
      actionAr: r.action_ar,
      eventCode: r.event_code,
      offsetMinutes: r.offset_minutes,
      durationMinutes: r.duration_minutes,
      appliesTo: r.applies_to as RoutineAppliesTo,
      recordedIn: r.recorded_in,
    })),
    holders: (holders.data ?? []).flatMap((h) =>
      h.staff ? [{ roleCode: h.role_code as RoleCode, buildingCode: h.building_code, name: h.staff.name_en, email: h.staff.email }] : [],
    ),
    duties: (duties.data ?? []).flatMap((d) =>
      d.staff ? [{ duty: d.duty as DutyCode, weekday: d.weekday, name: d.staff.name_en, email: d.staff.email }] : [],
    ),
    // People are shown only to those who may read the staff list.
    departments: (departments.data ?? []).map((d) => ({
      code: d.code,
      nameEn: d.name_en,
      nameAr: d.name_ar,
      seniorName: d.staff?.name_en ?? null,
      seniorEmail: d.staff?.email ?? null,
      heads: d.department_heads.flatMap((h) => (h.staff ? [{ name: h.staff.name_en, email: h.staff.email, grades: h.grades }] : [])),
    })),
    teachers: (teachers.data ?? []).flatMap((x) =>
      x.staff ? [{ name: x.staff.name_en, nameAr: x.staff.name_ar, email: x.staff.email, departments: x.departments, timetableName: x.timetable_name }] : [],
    ),
    subjects: (subjects.data ?? []).map((x) => ({
      code: x.code,
      nameEn: x.name_en,
      nameAr: x.name_ar,
      departmentCode: x.department_code,
      timetableNames: x.timetable_names,
    })),
  };
}
