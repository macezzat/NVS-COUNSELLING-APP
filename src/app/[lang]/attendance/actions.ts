"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { DATE } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { DOC_MAX_BYTES, DOC_MIME, DOC_TYPES, changedMarks, sniffDocument, type PostedMark } from "@/lib/attendance/rules";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";

// The database checks the permission, the times and the reasons again (app.save_register and
// the other functions of 20261215140000_attendance.sql) and writes the audit log.
const KNOWN = [
  "not_authorised",
  "no_year",
  "date_future",
  "not_school_day",
  "register_not_open",
  "class_unknown",
  "excuse_reason_required",
  "change_reason_required",
  "student_not_in_class",
  "no_bus_students",
  "not_a_bus_student",
  "bus_students_unmarked",
  "bus_check_open",
  "file_missing",
  "dates_invalid",
];
const known = (message: string) => (KNOWN.includes(message) ? message : "invalid");
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  return { lang, field: (n: string) => String(form.get(n) ?? "").trim() };
}

/** Marks as posted: s_<student> = status, r_ = reason, o_ and q_ = what the screen showed. */
function postedMarks(form: FormData): PostedMark[] {
  const text = (n: string) => String(form.get(n) ?? "").trim().slice(0, 300);
  return [...form.keys()]
    .filter((k) => k.startsWith("s_") && UUID.test(k.slice(2)))
    .map((k) => {
      const student = k.slice(2);
      return { student, status: text(k), reason: text(`r_${student}`), oldStatus: text(`o_${student}`), oldReason: text(`q_${student}`) };
    });
}

const buildingPage = (lang: string, building: string) => `/${lang}/attendance?building=${encodeURIComponent(building)}`;
const classPage = (lang: string, classCode: string, date: string) =>
  `/${lang}/attendance/${encodeURIComponent(classCode)}?date=${DATE.test(date) ? date : ""}`;

export async function saveBusCheck(form: FormData) {
  const { lang, field } = await read(form);
  const building = field("building");
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_bus_check", {
    p_building: building,
    p_entries: changedMarks(postedMarks(form), true),
    p_complete: field("intent") === "complete",
  });
  redirect(`${buildingPage(lang, building)}&${error ? `error=${known(error.message)}` : "saved=1"}`);
}

export async function saveRegister(form: FormData) {
  const { lang, field } = await read(form);
  const date = field("date");
  const page = classPage(lang, field("class"), date);
  if (!DATE.test(date)) redirect(`${page}&error=invalid`);
  const complete = field("intent") === "complete";
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_register", {
    p_class: field("class"),
    p_date: date,
    p_entries: changedMarks(postedMarks(form)),
    p_complete: complete,
    p_change_reason: field("changeReason").slice(0, 300) || null,
  });
  redirect(`${page}&${error ? `error=${known(error.message)}` : complete ? "completed=1" : "saved=1"}`);
}

export async function uploadDocument(form: FormData) {
  const { lang, field } = await read(form);
  const page = classPage(lang, field("class"), field("date"));
  const fail = (code: string): never => redirect(`${page}&error=${code}`);

  const student = field("student");
  const type = field("type");
  const file = form.get("file");
  if (!UUID.test(student) || !(DOC_TYPES as readonly string[]).includes(type)) fail("invalid");
  if (!DATE.test(field("from")) || !DATE.test(field("to"))) fail("dates_invalid");
  if (!(file instanceof File) || file.size === 0) return fail("file_missing");
  if (file.size > DOC_MAX_BYTES) fail("file_too_large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = sniffDocument(bytes);
  if (!contentType) return fail("file_type");
  const current = await currentSetup();
  if (!current) return fail("no_year");

  const supabase = await createClient();
  const path = `${current.yearId}/${student}/${randomUUID()}.${DOC_MIME[contentType]}`;
  const bucket = supabase.storage.from("absence-documents");
  const { error: uploadError } = await bucket.upload(path, bytes, { contentType });
  if (uploadError) return fail("not_authorised");
  const { error } = await supabase.rpc("add_absence_document", {
    p_student: student,
    p_from: field("from"),
    p_to: field("to"),
    p_type: type,
    p_path: path,
    p_file_name: file.name.slice(0, 200) || "document",
    p_content_type: contentType,
  });
  if (error) {
    await bucket.remove([path]); // no record, so no file either
    return fail(known(error.message));
  }
  redirect(`${page}&uploaded=1`);
}

export async function confirmRoster(form: FormData) {
  const { lang, field } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_bus_roster", { p_building: field("building") });
  redirect(`/${lang}/attendance/bus?${error ? `error=${known(error.message)}` : "saved=1"}`);
}

export async function reportAttendance(form: FormData) {
  const { lang } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_attendance");
  redirect(`/${lang}/attendance/check?${error ? `error=${known(error.message)}` : "saved=1"}`);
}
