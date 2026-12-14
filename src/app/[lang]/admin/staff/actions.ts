"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { isRoleCode } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { normaliseEmail } from "@/lib/auth/staff-gate";
import { createClient } from "@/lib/supabase/server";
import { addDays, schoolToday } from "@/lib/time/school-date";

// Every change below is checked again by the database's access rules and written to the
// audit log by database triggers (supabase/migrations), so it cannot happen unrecorded.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUILDING = /^B\d{1,2}$/;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  const field = (name: string) => String(form.get(name) ?? "").trim();
  return { lang, field, page: `/${lang}/admin/staff` };
}

export async function addStaff(form: FormData) {
  const { lang, field, page } = read(form);
  await requirePermission(lang, "staff.manage");
  const email = normaliseEmail(field("email"));
  const name = field("nameEn");
  if (!EMAIL.test(email) || !name) redirect(`${page}?error=invalid`);

  const supabase = await createClient();
  const { error } = await supabase.from("staff").insert({ email, name_en: name, name_ar: field("nameAr") });
  if (error) redirect(`${page}?error=${error.code === "23505" ? "exists" : "invalid"}`);
  redirect(`${page}?saved=1`);
}

export async function setActive(form: FormData) {
  const { lang, field, page } = read(form);
  const actor = await requirePermission(lang, "staff.manage");
  const staffId = field("userId");
  const active = field("active") === "true";
  if (!active && staffId === actor.id) redirect(`${page}?error=self`);

  // Closing access also ends the person's open sessions (database trigger).
  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").update({ active }).eq("id", staffId).select("id");
  if (error) redirect(`${page}?error=${error.hint === "self" ? "self" : "invalid"}`);
  if (!data?.length) redirect(`${page}?error=invalid`);
  redirect(`${page}?saved=1`);
}

export async function assignRole(form: FormData) {
  const { lang, field, page } = read(form);
  await requirePermission(lang, "staff.manage");
  const staffId = field("userId");
  const roleCode = field("roleCode");
  const buildingCode = field("buildingCode").toUpperCase() || null;
  if (!isRoleCode(roleCode) || (buildingCode !== null && !BUILDING.test(buildingCode))) {
    redirect(`${page}?error=invalid`);
  }
  const supabase = await createClient();
  const { data: year } = await supabase.from("academic_years").select("id").eq("is_current", true).maybeSingle();
  if (!year) redirect(`${page}?error=invalid`);

  const { error } = await supabase.from("role_assignments").insert({
    staff_id: staffId,
    role_code: roleCode,
    building_code: buildingCode,
    academic_year_id: year.id,
    starts_on: isoDate(schoolToday()),
  });
  if (error) redirect(`${page}?error=invalid`);
  redirect(`${page}?saved=1`);
}

export async function endRole(form: FormData) {
  const { lang, field, page } = read(form);
  await requirePermission(lang, "staff.manage");
  // Ends at the close of yesterday, so the role no longer applies from today.
  const endsOn = isoDate(addDays(schoolToday(), -1));
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("role_assignments")
    .update({ ends_on: endsOn })
    .eq("id", field("assignmentId"))
    .select("id");
  if (error || !data?.length) redirect(`${page}?error=invalid`);
  redirect(`${page}?saved=1`);
}
