"use server";

import { redirect } from "next/navigation";
import { DATE } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// app.hr_step and app.acknowledge_hr_case (20261218091000_hr_functions.sql) check the person, the order of the
// steps and the dates again; the audit log and the signature are written by the database.
const KNOWN = ["step_not_now", "case_closed", "date_invalid", "decision_invalid", "letter_required", "text_required", "not_authorised"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const STEPS = ["fault", "answer", "hearing", "decision", "told", "complaint", "complaint_answer", "lifted"];

const code = (error: { message: string }) => (KNOWN.includes(error.message) ? error.message : "invalid");

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  const id = String(form.get("id") ?? "");
  return { lang, id: UUID.test(id) ? id : null, text: (n: string, max = 4000) => String(form.get(n) ?? "").trim().slice(0, max), supabase: await createClient() };
}

/** One step of a case. Returns an error code, so the form keeps what was typed; on success back to the case. */
export async function recordStep(_: string | null, form: FormData): Promise<string | null> {
  const { lang, id, text, supabase } = await read(form);
  const step = text("step", 40);
  if (!id || !STEPS.includes(step)) return "invalid";
  const on = text("on", 10);
  if (on && !DATE.test(on)) return "date_invalid";
  const { error } = await supabase.rpc("hr_step", {
    p_case: id,
    p_step: step,
    p_body: text("body"),
    p_detail: step === "decision" ? { decision: text("decision", 40), period: text("period", 200) } : step === "told" ? { letter: text("letter", 200) } : {},
    ...(on ? { p_on: on } : {}),
  });
  if (error) return code(error);
  redirect(`/${lang}/hr/cases/${id}?saved=1`);
}

/** The staff member confirms receipt of the decision. */
export async function confirmCaseReceipt(form: FormData) {
  const { lang, id, supabase } = await read(form);
  if (!id) redirect(`/${lang}/hr/cases`);
  const { error } = await supabase.rpc("acknowledge_hr_case", { p_case: id, p_language: lang });
  redirect(`/${lang}/hr/cases/${id}?${error ? `error=${code(error)}` : "saved=1"}`);
}
