"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// The database checks the building, the task and the date again (app.confirm_task) and keeps the time.
const KNOWN = ["not_authorised", "already_confirmed", "not_a_confirm_task", "unknown_building"];
const BUILDING = /^B\d{1,2}$/;

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  return { lang, field: (n: string) => String(form.get(n) ?? "").trim() };
}

export async function confirmTask(form: FormData) {
  const { lang, field } = read(form);
  await requireUser(lang);
  const building = field("building");
  const page = `/${lang}/today?building=${BUILDING.test(building) ? building : ""}`;
  const task = Number(field("task"));
  if (!BUILDING.test(building) || !Number.isInteger(task)) redirect(`${page}&error=invalid`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_task", { p_building: building, p_task: task, p_slot: field("slot") });
  if (error) redirect(`${page}&error=${KNOWN.includes(error.message) ? error.message : "invalid"}`);
  redirect(`${page}&saved=1`);
}

export async function acknowledgeAlert(form: FormData) {
  const { lang, field } = read(form);
  await requireUser(lang);
  const supabase = await createClient();
  const { error } = await supabase.rpc("acknowledge_alert", { p_key: field("key") });
  redirect(`/${lang}/alerts${error ? "?error=invalid" : ""}`);
}
