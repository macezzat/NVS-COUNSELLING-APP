import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildingsFor, can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { targetNumber } from "@/lib/lessons/rules";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

type Client = SupabaseClient<Database>;
type Fn = Database["public"]["Functions"];
export type MissedRow = Fn["missed_list"]["Returns"][number];
export type WarningRow = Fn["warning_list"]["Returns"][number];
export type DeductionRow = Fn["deduction_list"]["Returns"][number];
export type SubjectRow = Fn["subject_attendance"]["Returns"][number];

/** What a person may open of the lesson follow-up; the database applies the same limits to every row. */
export function dutyAccess(user: CurrentUser) {
  const department = can(user, "department.read");
  const all = can(user, "warnings.read");
  const teaches = can(user, "lessons.take");
  const buildings = buildingsFor(user, "lessons.read");
  return {
    missed: teaches || department || buildings.length > 0,
    warnings: teaches || department || all || can(user, "warnings.hr"),
    marks: department || all,
    subjects: buildings.length > 0,
    absences: can(user, "cover.manage"),
  };
}

export const missLimit = (setup: YearSetup) => targetNumber(setup.targets, "LESSON_MISS_WEEK");
export const recordMinutes = (setup: YearSetup) => targetNumber(setup.targets, "LESSON_ATT_MIN");

const read = <T>(what: string, { data, error }: { data: T[] | null; error: { message: string } | null }): T[] => {
  if (error) throw new Error(`The ${what} could not be read: ${error.message}`);
  return data ?? [];
};

export const loadMissed = (supabase: Client, from: string, to: string): Promise<MissedRow[]> =>
  allRows((a, b) => supabase.rpc("missed_list", { p_from: from, p_to: to }).range(a, b));
export const loadWarnings = (supabase: Client): Promise<WarningRow[]> => allRows((a, b) => supabase.rpc("warning_list", {}).range(a, b));
export const loadWarning = async (supabase: Client, id: string) => read("warning", await supabase.rpc("warning_list", { p_id: id }))[0];
export const loadWarningLessons = async (supabase: Client, id: string) => read("lessons", await supabase.rpc("warning_lessons", { p_id: id }));
export const loadDeductions = (supabase: Client): Promise<DeductionRow[]> => allRows((a, b) => supabase.rpc("deduction_list", {}).range(a, b));
export const loadSubjectAttendance = (supabase: Client, building: string, filter: { classCode?: string; studentNo?: string } = {}): Promise<SubjectRow[]> =>
  allRows((a, b) => supabase.rpc("subject_attendance", { p_building: building, p_class: filter.classCode, p_student: filter.studentNo }).range(a, b));
export const loadTeachers = async (supabase: Client) => read("teachers", await supabase.rpc("teacher_list", {}));
export const loadLessonsToCover = async (supabase: Client, date: string) => read("lessons", await supabase.rpc("lessons_to_cover", { p_date: date }));

/** Notices not acknowledged yet, newest first; read once per request (menu count and Alerts page). */
export const openNotices = cache(async (user: CurrentUser) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_notices")
    .select("id, kind, data, created_at, seen_at")
    .eq("staff_id", user.id)
    .is("acknowledged_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
});
