"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// app.record_absence and app.assign_cover check the permission, dates and people again.
const KNOWN = [
  "not_authorised",
  "date_passed",
  "reason_required",
  "not_supervisor_of_building",
  "already_recorded",
  "cover_already_assigned",
  "invalid_cover",
  "absence_not_found",
];
const UUID = /^[0-9a-f-]{36}$/;

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  return { lang, field: (n: string) => String(form.get(n) ?? "").trim() };
}
const fail = (lang: string, message: string) => redirect(`/${lang}/admin/cover?error=${KNOWN.includes(message) ? message : "invalid"}`);

export async function recordAbsence(form: FormData) {
  const { lang, field } = read(form);
  await requireUser(lang);
  // The supervisor field carries "staff id|building".
  const [staff, building] = field("supervisor").split("|");
  if (!UUID.test(staff ?? "") || !/^B\d{1,2}$/.test(building ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(field("date"))) fail(lang, "invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_absence", { p_staff: staff, p_date: field("date"), p_building: building, p_reason: field("reason") });
  if (error) fail(lang, error.message);
  redirect(`/${lang}/admin/cover?saved=1`);
}

export async function assignCover(form: FormData) {
  const { lang, field } = read(form);
  await requireUser(lang);
  if (!UUID.test(field("absence")) || !UUID.test(field("cover"))) fail(lang, "invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_cover", { p_absence: field("absence"), p_cover: field("cover") });
  if (error) fail(lang, error.message);
  redirect(`/${lang}/admin/cover?saved=1`);
}
