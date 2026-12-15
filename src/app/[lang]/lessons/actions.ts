"use server";

import { redirect } from "next/navigation";
import { DATE } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { findLesson, lessonKey, loadLessons, type LessonKey } from "@/lib/lessons/load";
import { changedLessonMarks, lessonQuery, type LessonMark } from "@/lib/lessons/rules";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";

// The database checks the teacher, the times and the marks again (app.save_lesson and the other
// functions of 20261215201000_lesson_functions.sql) and writes the audit log.
const KNOWN = [
  "not_authorised", "not_school_day", "lesson_unknown", "lesson_not_started", "lesson_reason_required", "lesson_saved",
  "group_empty", "student_not_in_class", "minutes_invalid", "check_withdrawn", "result_invalid", "not_found",
];
const known = (message: string) => (KNOWN.includes(message) ? message : "invalid");
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  return { lang, key: lessonKey((n) => form.get(n)), text: (n: string) => String(form.get(n) ?? "").trim().slice(0, 300) };
}

const query = (k: LessonKey) => lessonQuery({ class_code: k.classCode, period: k.period, group_code: k.group });

export async function saveLesson(form: FormData) {
  const { lang, key, text } = await read(form);
  if (!key) return redirect(`/${lang}/lessons?error=lesson_unknown`);
  const page = `/${lang}/lessons/take?${query(key)}`;
  const current = await currentSetup();
  const supabase = await createClient();
  const lesson = current && findLesson(await loadLessons(supabase, current.setup, isoToday()), key);
  if (!lesson) return redirect(`${page}&error=lesson_unknown`);
  const marks: LessonMark[] = [...form.keys()]
    .filter((k) => k.startsWith("s_") && UUID.test(k.slice(2)))
    .map((k) => {
      const student = k.slice(2);
      return {
        student, status: text(k), sinceTap: text(`t_${student}`), reason: text(`r_${student}`),
        oldStatus: text(`o_${student}`), oldReason: text(`q_${student}`),
      };
    });
  const { error } = await supabase.rpc("save_lesson", {
    p_class: key.classCode, p_period: key.period, p_group: key.group,
    p_entries: changedLessonMarks(marks, lesson.times, schoolMinutes()),
    p_reason: text("reason") || null,
  });
  redirect(`${page}&${error ? `error=${known(error.message)}` : "saved=1"}`);
}

export async function startCover(form: FormData) {
  const { lang, key } = await read(form);
  if (!key) return redirect(`/${lang}/lessons?error=lesson_unknown`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_cover", { p_class: key.classCode, p_period: key.period, p_group: key.group });
  redirect(error ? `/${lang}/lessons?error=${known(error.message)}` : `/${lang}/lessons/take?${query(key)}`);
}

export async function cancelCover(form: FormData) {
  const { lang, key } = await read(form);
  if (!key) return redirect(`/${lang}/lessons?error=lesson_unknown`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_cover", { p_class: key.classCode, p_period: key.period, p_group: key.group });
  redirect(`/${lang}/lessons?${error ? `error=${known(error.message)}` : "cancelled=1"}`);
}

export async function saveGroup(form: FormData) {
  const { lang, key } = await read(form);
  if (!key) return redirect(`/${lang}/lessons?error=lesson_unknown`);
  const students = form.getAll("student").map(String).filter((s) => UUID.test(s));
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_lesson_group", { p_class: key.classCode, p_period: key.period, p_group: key.group, p_students: students });
  redirect(error ? `/${lang}/lessons/group?${query(key)}&error=${known(error.message)}` : `/${lang}/lessons/take?${query(key)}&group_saved=1`);
}

export async function recordCheck(form: FormData) {
  const { lang, text } = await read(form);
  const building = text("building");
  const date = text("date");
  const page = `/${lang}/lessons/building?building=${/^B\d{1,2}$/.test(building) ? building : ""}&date=${DATE.test(date) ? date : ""}`;
  if (!UUID.test(text("check"))) redirect(`${page}&error=not_found`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_lesson_check", { p_check: text("check"), p_result: text("result"), p_note: text("note") || null });
  redirect(`${page}&${error ? `error=${known(error.message)}` : "saved=1"}`);
}
