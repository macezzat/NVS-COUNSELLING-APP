"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { CASE_ACTIONS } from "@/lib/followup/rules";
import { createClient } from "@/lib/supabase/server";

// The app.* functions check the building, the student and the rules again and keep the time.
const KNOWN = [
  "not_authorised", "student_not_enrolled", "time_invalid", "person_required", "summary_required", "followup_passed", "id_number",
  "not_found", "already_closed", "result_required", "reason_required", "case_not_open", "note_required", "contacts_missing", "outcome_required",
];

/** The only pages a form may return to. */
const BACK = /^(calls|contacts|contacts\/new|followup\/[0-9a-f-]{36}|students\/S\d{5,})(\?[\w=&-]*)?(#[\w-]*)?$/;

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  const field = (n: string) => String(form.get(n) ?? "").trim();
  const page = (n: string) => (BACK.test(field(n)) ? field(n) : "contacts");
  /** Back to the page with ?saved= or ?error=. */
  const done = (error: { message: string } | null, saved = "1"): never => {
    const [path, hash] = (error && field("errorBack") ? page("errorBack") : page("back")).split("#");
    const result = error ? `error=${KNOWN.includes(error.message) ? error.message : "invalid"}` : `saved=${saved}`;
    redirect(`/${lang}/${path}${path.includes("?") ? "&" : "?"}${result}${hash ? `#${hash}` : ""}`);
  };
  return { field, done, checked: (n: string) => form.get(n) === "on" };
}

export async function logContact(form: FormData) {
  const { field, done, checked } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_contact", {
    p_student: field("student"),
    p_data: {
      at: field("at"),
      direction: field("direction") || "outgoing",
      guardian: field("guardian") === "OTHER" ? "" : field("guardian"),
      person: field("person"),
      channel: field("channel") || "phone",
      reason: field("reason"),
      outcome: field("outcome") || "reached",
      given_reason: field("givenReason"),
      summary: field("summary"),
      action_needed: checked("actionNeeded"),
      action_taken: field("actionTaken"),
      counsellor_informed: field("counsellorInformed"),
      followup_on: field("followupOn"),
    },
  });
  done(error);
}

export async function updateContact(form: FormData) {
  const { field, done } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_contact", { p_id: field("id"), p_result: field("result"), p_next: field("next") || null, p_close: field("intent") !== "keep" });
  done(error);
}

export async function cancelContact(form: FormData) {
  const { field, done } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_contact", { p_id: field("id"), p_reason: field("reason") });
  done(error, "cancelled");
}

export async function addCaseAction(form: FormData) {
  const { field, done } = await read(form);
  if (!(CASE_ACTIONS as readonly string[]).includes(field("kind"))) done({ message: "invalid" });
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_case_action", { p_case: field("case"), p_kind: field("kind"), p_note: field("note") || null });
  done(error);
}

export async function closeCase(form: FormData) {
  const { field, done } = await read(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_case", { p_case: field("case"), p_outcome: field("outcome") });
  done(error, "closed");
}
