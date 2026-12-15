"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { ALONE, LATE_REASONS } from "@/lib/attendance/rules";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// app.record_late_arrival checks gate duty or the building, the time and duplicates again.
const KNOWN = [
  "not_authorised",
  "no_year",
  "student_not_enrolled",
  "not_school_day",
  "time_invalid",
  "not_late",
  "brought_by_required",
  "reason_required",
  "already_recorded",
  "date_passed",
  "not_found",
];
const known = (message: string) => (KNOWN.includes(message) ? message : "invalid");

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  return { lang, field: (n: string) => String(form.get(n) ?? "").trim() };
}

export async function recordLate(form: FormData) {
  const { lang, field } = await read(form);
  const student = field("student");
  const fail = (code: string): never => redirect(`/${lang}/late?student=${encodeURIComponent(student)}&error=${code}`);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(field("time"))) fail("time_invalid");
  if (!(LATE_REASONS as readonly string[]).includes(field("reason"))) fail("reason_required");
  const chosen = field("broughtBy");
  const broughtBy = chosen === "OTHER_ADULT" ? field("broughtByName") : chosen === ALONE ? ALONE : chosen;
  if (!broughtBy) fail("brought_by_required");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_late_arrival", {
    p_student: student,
    p_arrived: field("time"),
    p_reason: field("reason"),
    p_reason_text: field("reasonText").slice(0, 300) || null,
    p_brought_by: broughtBy.slice(0, 120),
    p_parent_informed: form.get("parentInformed") === "on",
  });
  if (error) fail(known(error.message));
  redirect(`/${lang}/late?saved=${data}`);
}

export async function cancelLate(form: FormData) {
  const { lang, field } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_late_arrival", { p_id: field("id"), p_reason: field("reason").slice(0, 300) });
  redirect(`/${lang}/late?${error ? `error=${known(error.message)}` : "cancelled=1"}`);
}
