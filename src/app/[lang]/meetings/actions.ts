"use server";

import { redirect } from "next/navigation";
import { DATE } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { getSignInState, requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { findTimes, loadBusy } from "@/lib/meetings/load";
import { at, availability, LENGTHS, local, type Availability } from "@/lib/meetings/rules";
import { createClient } from "@/lib/supabase/server";

// The functions of 20261216181000_meeting_functions.sql check the person and the rules again, and the
// database writes the audit log.
const KNOWN = [
  "not_authorised", "time_invalid", "text_required", "meeting_exists", "person_required", "too_many", "meeting_clash", "meeting_closed", "meeting_over",
  "answer_invalid", "cannot_decline", "reason_required", "time_or_reason", "already_invited", "not_found", "final_too_early", "dates_invalid",
];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const code = (error: { message: string }) => (KNOWN.includes(error.message) ? error.message : "invalid");

async function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  await requireUser(lang);
  const id = String(form.get("id") ?? "");
  const text = (n: string, max = 2000) => String(form.get(n) ?? "").trim().slice(0, max);
  return { lang, id: UUID.test(id) ? id : null, text, supabase: await createClient() };
}

/** Back to the page with the result of the change. */
function done(page: string, error: { message: string } | null): never {
  redirect(`${page}${page.includes("?") ? "&" : "?"}${error ? `error=${code(error)}` : "saved=1"}`);
}

/** Date, start and length of a form. A free time chosen with its button comes as one value, `when`. */
function when(form: FormData): { p_date: string; p_start: string; p_minutes: number } | null {
  const [d, t] = String(form.get("when") ?? "").split(" ");
  const p_date = d || String(form.get("date") ?? "");
  const p_start = t || String(form.get("time") ?? "");
  const p_minutes = Number(form.get("minutes"));
  return DATE.test(p_date) && CLOCK.test(p_start) && Number.isInteger(p_minutes) && p_minutes > 0 ? { p_date, p_start, p_minutes } : null;
}

export interface Plan {
  times: { date: string; start: string; end: string; onDuty: string[] }[];
  states: Record<string, Availability>;
}

/** For the new meeting form: the first free times, and how everyone stands at the chosen time. Never why. */
export async function checkCalendars(input: { required: string[]; optional: string[]; minutes: number; date: string; time: string; search: boolean }): Promise<Plan> {
  const state = await getSignInState();
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string" && UUID.test(i)).slice(0, 198) : []);
  const current = await currentSetup();
  const minutes = Number(input.minutes);
  if (state.kind !== "staff" || !state.user.signed || !current || !LENGTHS.includes(minutes as (typeof LENGTHS)[number])) return { times: [], states: {} };
  const supabase = await createClient();
  const required = [state.user.id, ...ids(input.required)];
  const times = input.search ? await findTimes(supabase, current.setup, required, minutes) : [];
  const states: Plan["states"] = {};
  if (DATE.test(input.date) && CLOCK.test(input.time)) {
    const start = at(input.date, input.time);
    const range = { start, end: start + minutes * 60_000 };
    const all = [...new Set([...required, ...ids(input.optional)])].slice(0, 200);
    if (!Number.isNaN(start)) {
      const busy = await loadBusy(supabase, all, input.date, local(range.end).date);
      for (const p of all) states[p] = availability(p, range, busy);
    }
  }
  return { times: times.map((x) => ({ date: local(x.start).date, start: local(x.start).time, end: local(x.end).time, onDuty: x.onDuty })), states };
}

/** Sends the request. Errors come back to the form, so that nothing has to be typed again. */
export async function proposeMeeting(_: string | null, form: FormData): Promise<string | null> {
  const { lang, text, supabase } = await read(form);
  const time = when(form);
  if (!time) return "time_invalid";
  const list = (n: string) => form.getAll(n).map(String).filter((x) => UUID.test(x));
  const warning = text("warning");
  const { data, error } = await supabase.rpc("propose_meeting", {
    p_subject: text("subject", 200), p_notes: text("notes"), p_place: text("place", 200), ...time, p_required: list("required"), p_optional: list("optional"),
    ...(UUID.test(warning) ? { p_warning: warning } : {}),
  });
  if (error) return code(error);
  redirect(`/${lang}/meetings/${data}?sent=1`);
}

export async function answerMeeting(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/calendar`, { message: "not_found" });
  const times = [1, 2, 3].map((n) => [text(`date${n}`), text(`time${n}`)]).filter(([d, t]) => d || t);
  const { error } = times.some(([d, t]) => !DATE.test(d) || !CLOCK.test(t))
    ? { error: { message: "time_invalid" } }
    : await supabase.rpc("answer_meeting", { p_id: id, p_answer: text("answer"), p_reason: text("reason", 500), p_times: times.map((x) => x.join(" ")) });
  done(`/${lang}/meetings/${id}`, error);
}

export async function changeMeeting(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/calendar`, { message: "not_found" });
  const time = when(form);
  const { error } = time
    ? await supabase.rpc("change_meeting", { p_id: id, p_subject: text("subject", 200), p_notes: text("notes"), p_place: text("place", 200), ...time })
    : { error: { message: "time_invalid" } };
  done(`/${lang}/meetings/${id}`, error);
}

export async function setFinalTime(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/calendar`, { message: "not_found" });
  const time = when(form);
  const { error } = time ? await supabase.rpc("set_final_time", { p_id: id, p_place: text("place", 200), ...time }) : { error: { message: "time_invalid" } };
  done(`/${lang}/meetings/${id}`, error);
}

export async function setRequired(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id || !UUID.test(text("staff"))) return done(`/${lang}/calendar`, { message: "not_found" });
  const { error } = await supabase.rpc("set_meeting_required", { p_id: id, p_staff: text("staff"), p_required: text("required") === "1" });
  done(`/${lang}/meetings/${id}`, error);
}

export async function addPerson(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/calendar`, { message: "not_found" });
  const { error } = UUID.test(text("staff"))
    ? await supabase.rpc("add_to_meeting", { p_id: id, p_staff: text("staff"), p_required: text("required") === "1" })
    : { error: { message: "person_required" } };
  done(`/${lang}/meetings/${id}`, error);
}

export async function cancelMeeting(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  if (!id) return done(`/${lang}/calendar`, { message: "not_found" });
  const { error } = await supabase.rpc("cancel_meeting", { p_id: id, p_reason: text("reason", 300) });
  done(`/${lang}/meetings/${id}`, error);
}

export async function saveBusyTime(form: FormData) {
  const { lang, text, supabase } = await read(form);
  const [date, from, to] = [text("date"), text("from"), text("to")];
  const { error } = DATE.test(date) && CLOCK.test(from) && CLOCK.test(to)
    ? await supabase.rpc("save_busy_time", { p_date: date, p_start: from, p_end: to, p_note: text("note", 200) })
    : { error: { message: "time_invalid" } };
  done(`/${lang}/calendar${DATE.test(date) ? `?date=${date}` : ""}`, error);
}

export async function removeBusyTime(form: FormData) {
  const { lang, id, text, supabase } = await read(form);
  const { error } = id ? await supabase.rpc("remove_busy_time", { p_id: id }) : { error: { message: "not_found" } };
  const date = text("date");
  done(`/${lang}/calendar${DATE.test(date) ? `?date=${date}` : ""}`, error);
}
