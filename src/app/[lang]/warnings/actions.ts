"use server";

import { redirect } from "next/navigation";
import { DATE } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// The functions of 20261216081000_lesson_follow_up_functions.sql check the person and the rules again
// and the database writes the audit log.
const KNOWN = [
  "not_authorised", "reason_required", "text_required", "outcome_invalid", "reply_missing", "warning_cancelled", "warning_closed",
  "dates_invalid", "not_a_teacher", "no_days", "none_chosen", "deduction_withdrawn", "already_decided", "not_found", "hr_case", "hr_decided",
];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  const id = String(form.get("id") ?? "");
  return { lang, id: UUID.test(id) ? id : null, text: (n: string, max = 2000) => String(form.get(n) ?? "").trim().slice(0, max), supabase: await createClient() };
}

/** Back to the page with the result of the change. */
function done(page: string, error: { message: string } | null): never {
  const sign = page.includes("?") ? "&" : "?";
  redirect(`${page}${sign}${error ? `error=${KNOWN.includes(error.message) ? error.message : "invalid"}` : "saved=1"}`);
}

export async function replyWarning(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/warnings`, { message: "not_found" });
  const { error } = await supabase.rpc("reply_warning", { p_id: id, p_text: text("text") });
  done(`/${lang}/warnings/${id}`, error);
}

export async function confirmReceipt(form: FormData) {
  const { lang, id, supabase } = await read(form);
  if (!id) return done(`/${lang}/warnings`, { message: "not_found" });
  const { error } = await supabase.rpc("acknowledge_warning", { p_id: id, p_language: lang });
  done(`/${lang}/warnings/${id}`, error);
}

export async function recordOutcome(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/warnings`, { message: "not_found" });
  const { error } = await supabase.rpc("record_warning_outcome", { p_id: id, p_outcome: text("outcome"), p_text: text("text") });
  done(`/${lang}/warnings/${id}`, error);
}

export async function recordHrAction(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/warnings`, { message: "not_found" });
  const { error } = await supabase.rpc("record_hr_action", { p_id: id, p_text: text("text") });
  done(`/${lang}/warnings/${id}`, error);
}

export async function cancelWarning(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/warnings`, { message: "not_found" });
  const { error } = await supabase.rpc("cancel_warning", { p_id: id, p_reason: text("reason", 300) });
  done(`/${lang}/warnings/${id}`, error);
}

export async function acknowledgeNotice(form: FormData) {
  const { lang, id, supabase } = await read(form);
  const { error } = id ? await supabase.rpc("acknowledge_notice", { p_id: id }) : { error: { message: "not_found" } };
  redirect(`/${lang}/alerts${error ? "?error=invalid" : ""}`);
}

export async function decideDeductions(form: FormData) {
  const { lang, text, supabase } = await read(form);
  const ids = form.getAll("deduction").map(String).filter((x) => UUID.test(x));
  const page = `/${lang}/lessons/marks`;
  if (!ids.length) return done(page, { message: "none_chosen" });
  const { error } = await supabase.rpc("decide_deductions", { p_ids: ids, p_approve: text("decision") === "approve", p_reason: text("reason", 300) });
  done(page, error);
}

export async function recordTeacherAbsence(form: FormData) {
  const { lang, text, supabase } = await read(form);
  const [staff, from, to] = [text("teacher"), text("from"), text("to") || text("from")];
  const page = `/${lang}/admin/teacher-absences`;
  if (!UUID.test(staff)) return done(page, { message: "not_a_teacher" });
  if (!DATE.test(from) || !DATE.test(to)) return done(page, { message: "dates_invalid" });
  const { error } = await supabase.rpc("record_teacher_absence", { p_staff: staff, p_from: from, p_to: to, p_reason: text("reason", 300) });
  done(error ? page : `${page}?date=${from}`, error);
}

export async function removeTeacherAbsence(form: FormData) {
  const { lang, id, supabase } = await read(form);
  const { error } = id ? await supabase.rpc("remove_teacher_absence", { p_id: id }) : { error: { message: "not_found" } };
  done(`/${lang}/admin/teacher-absences`, error);
}
