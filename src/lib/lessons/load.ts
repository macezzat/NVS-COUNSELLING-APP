import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildingsFor, can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { bellTable } from "@/lib/control/engine";
import { nowFor } from "@/lib/control/load";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/types";
import type { Schedule } from "@/lib/time/bell";
import { schoolMinutes, schoolToday } from "@/lib/time/school-date";
import { periodsOf } from "@/lib/timetable/resolve";
import type { TimetableContext, TimetableLesson } from "@/lib/timetable/types";
import { lessonLimits, lessonState, lessonTimes, type LessonState, type LessonTimes } from "./rules";

type Client = SupabaseClient<Database>;
type LessonRow = Database["public"]["Functions"]["lessons_on"]["Returns"][number];
export type RosterRow = Database["public"]["Functions"]["lesson_roster"]["Returns"][number];

export interface Lesson extends LessonRow {
  times: LessonTimes;
  /** Last minute to record on time. */
  recordBy: number;
  state: LessonState;
}

export const lessonAccess = (user: CurrentUser) => {
  const reads = buildingsFor(user, "lessons.read");
  return {
    teaches: can(user, "lessons.take"),
    any: reads === "all" || reads.length > 0,
    reads: (code: string) => reads === "all" || reads.includes(code),
    checks: (code: string) => can(user, "lessons.check", { buildingCode: code }),
  };
};

/** Every lesson of a day by start time, with its state. Others' lessons carry no attendance (`visible` is false). */
export async function loadLessons(supabase: Client, setup: YearSetup, date: string): Promise<Lesson[]> {
  const { data, error } = await supabase.rpc("lessons_on", { p_date: date });
  if (error) throw new Error(`The lessons could not be read: ${error.message}`);
  const bells = bellTable(setup.bells);
  const limit = lessonLimits(setup.targets).record;
  const now = nowFor(date);
  return (data ?? [])
    .flatMap((l) => {
      const times = lessonTimes(bells, l.schedule as Schedule, l.period);
      if (!times) return [];
      const minutes = limit ?? times.end - times.start;
      const saved = l.saved_at ? (schoolToday(new Date(l.saved_at)).toISOString().slice(0, 10) === date ? schoolMinutes(new Date(l.saved_at)) : Infinity) : null;
      return [{ ...l, times, recordBy: times.start + minutes, state: lessonState(times, minutes, saved, now) }];
    })
    .sort((a, b) => a.times.start - b.times.start || a.class_code.localeCompare(b.class_code, "en", { numeric: true }) || a.group_code.localeCompare(b.group_code));
}

export interface LessonKey {
  classCode: string;
  period: number;
  group: string;
}

/** Class, period and group from a link or a form; null when they are not well formed. */
export function lessonKey(get: (name: string) => unknown): LessonKey | null {
  const text = (n: string) => (typeof get(n) === "string" ? (get(n) as string).trim() : "");
  const period = Number(text("period"));
  const classCode = text("class").toUpperCase();
  return classCode && classCode.length <= 12 && Number.isInteger(period) && period > 0 && period <= 12 ? { classCode, period, group: text("group").slice(0, 30) } : null;
}

export const findLesson = (lessons: Lesson[], k: LessonKey | null) =>
  lessons.find((l) => k && l.class_code === k.classCode && l.period === k.period && l.group_code === k.group);

export async function loadLessonRoster(supabase: Client, date: string, k: LessonKey): Promise<RosterRow[]> {
  const { data, error } = await supabase.rpc("lesson_roster", { p_date: date, p_class: k.classCode, p_period: k.period, p_group: k.group });
  if (error) throw new Error(`The class list could not be read: ${error.message}`);
  return data ?? [];
}

/** The checks of a building on one day, those without a result first. */
export async function loadBuildingChecks(supabase: Client, yearId: string, classes: string[], date: string) {
  if (!classes.length) return [];
  const rows = await allRows((from, to) =>
    supabase
      .from("lesson_checks")
      .select("id, kind, opened_at, result, result_note, result_at, students!inner(student_no, name_en, name_ar), lesson_registers!inner(class_code, period, on_date, academic_year_id)")
      .eq("lesson_registers.academic_year_id", yearId)
      .eq("lesson_registers.on_date", date)
      .in("lesson_registers.class_code", classes)
      .is("withdrawn_at", null)
      .order("id")
      .range(from, to),
  );
  return rows.sort((a, b) => Number(!!a.result) - Number(!!b.result) || a.opened_at.localeCompare(b.opened_at));
}

// ---------------------------------------------------------------------------
// Timetable import
// ---------------------------------------------------------------------------

export async function teacherDirectory(supabase: Client) {
  const { data, error } = await supabase.rpc("teacher_directory");
  if (error) throw new Error(`The teachers could not be read: ${error.message}`);
  return data ?? [];
}

type Directory = Awaited<ReturnType<typeof teacherDirectory>>;

export function timetableContext(setup: YearSetup, directory: Directory): TimetableContext {
  const bells = bellTable(setup.bells);
  return {
    classes: setup.classes.map((c) => ({ code: c.code, schedule: c.schedule })),
    subjects: setup.subjects.map((s) => ({ code: s.code, nameEn: s.nameEn, timetableNames: s.timetableNames })),
    teachers: directory.map((t) => ({ email: t.email, name: t.name_en, timetableName: t.timetable_name })),
    weekendDays: setup.year.weekendDays,
    periods: { A: periodsOf(bells, "A"), B: periodsOf(bells, "B") },
  };
}

/** The timetable that applies on a date, in the shape the readers return. */
export async function loadTimetable(supabase: Client, yearId: string, directory: Directory, date: string): Promise<TimetableLesson[]> {
  const { data: timetable } = await supabase
    .from("timetables")
    .select("id")
    .eq("academic_year_id", yearId)
    .lte("valid_from", date)
    .order("valid_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!timetable) return [];
  const rows = await allRows((from, to) =>
    supabase.from("timetable_lessons").select("class_code, weekday, period, group_code, subject_code, room, timetable_lesson_teachers(staff_id)").eq("timetable_id", timetable.id).order("id").range(from, to),
  );
  const email = new Map(directory.map((t) => [t.staff_id, t.email]));
  return rows
    .map((r) => ({
      classCode: r.class_code, weekday: r.weekday, period: r.period, group: r.group_code, subjectCode: r.subject_code, room: r.room,
      teachers: r.timetable_lesson_teachers.flatMap((t) => email.get(t.staff_id) ?? []),
    }))
    .sort((a, b) => a.classCode.localeCompare(b.classCode, "en", { numeric: true }) || a.weekday - b.weekday || a.period - b.period || a.group.localeCompare(b.group));
}

