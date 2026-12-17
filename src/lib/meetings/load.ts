import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentUser } from "@/lib/auth/session";
import type { WarningRow } from "@/lib/lessons/follow-up-load";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/types";
import { parseClock } from "@/lib/time/bell";
import { freeTimes, local, nextDate, schoolDay, type Busy, type FreeTime } from "./rules";

type Client = SupabaseClient<Database>;
type Fn = Database["public"]["Functions"];
export type CalendarRow = Fn["my_calendar"]["Returns"][number];
export type MeetingRow = Fn["meeting_list"]["Returns"][number];
export type MeetingPerson = Fn["meeting_people_list"]["Returns"][number];
export type DirectoryRow = Fn["staff_directory"]["Returns"][number];

/** One's own calendar with the reasons, at most 62 days. */
export const loadMyCalendar = (supabase: Client, from: string, to: string): Promise<CalendarRow[]> =>
  allRows((a, b) => supabase.rpc("my_calendar", { p_from: from, p_to: to }).range(a, b));

/** Own meetings from today on, and those cancelled or lapsed in the last week. */
export const loadMeetings = (supabase: Client): Promise<MeetingRow[]> => allRows((a, b) => supabase.rpc("meeting_list", {}).range(a, b));

export async function loadMeeting(supabase: Client, id: string): Promise<MeetingRow | undefined> {
  const { data, error } = await supabase.rpc("meeting_list", { p_id: id });
  if (error) throw new Error(`The meeting could not be read: ${error.message}`);
  return data[0];
}

export const loadMeetingPeople = (supabase: Client, id: string): Promise<MeetingPerson[]> =>
  allRows((a, b) => supabase.rpc("meeting_people_list", { p_id: id }).range(a, b));

/** Times suggested in this round: one's own, or everyone's for whoever runs the meeting. */
export async function loadSuggestions(supabase: Client, meeting: MeetingRow) {
  const { data, error } = await supabase.from("meeting_suggestions").select("staff_id, starts_at").eq("meeting_id", meeting.id).eq("round", meeting.round).order("starts_at");
  if (error) throw new Error(`The suggestions could not be read: ${error.message}`);
  return data;
}

/** Every time suggested in any round, for the printed notice. */
export async function loadAllSuggestions(supabase: Client, id: string) {
  const { data, error } = await supabase.from("meeting_suggestions").select("staff_id, round, starts_at").eq("meeting_id", id).order("starts_at");
  if (error) throw new Error(`The suggestions could not be read: ${error.message}`);
  return data;
}

/** The answers of earlier rounds (proof of who was asked, when, and what they said). */
export async function loadEarlierAnswers(supabase: Client, id: string) {
  const { data, error } = await supabase.from("meeting_earlier_answers").select("*").eq("meeting_id", id).order("round").order("staff_id");
  if (error) throw new Error(`The earlier answers could not be read: ${error.message}`);
  return data;
}

export const loadDirectory = (supabase: Client): Promise<DirectoryRow[]> => allRows((a, b) => supabase.rpc("staff_directory").range(a, b));

/** When people are busy, without the reason. `except`: a meeting that is being changed. */
export async function loadBusy(supabase: Client, staff: string[], from: string, to: string, except?: string): Promise<Busy[]> {
  if (!staff.length) return [];
  const rows = await allRows((a, b) => supabase.rpc("busy_times_of", { p_staff: staff, p_from: from, p_to: to, ...(except ? { p_except: except } : {}) }).range(a, b));
  return rows.map((r) => ({ staffId: r.staff_id, start: Date.parse(r.starts_at), end: Date.parse(r.ends_at), soft: r.soft }));
}

/** The school day for meetings: from the first bell event to the deadline of the daily report. */
export function meetingWindow(setup: Pick<YearSetup, "bells">): { from: number; to: number } {
  const minutes = setup.bells.flatMap((b) => [b.timeA, b.timeB]).filter((x): x is string => !!x).map(parseClock);
  const report = setup.bells.find((b) => b.code === "REPORT_DEADLINE");
  const ends = [report?.timeA, report?.timeB].filter((x): x is string => !!x).map(parseClock);
  return minutes.length ? { from: Math.min(...minutes), to: Math.max(...(ends.length ? ends : minutes)) } : { from: 0, to: 0 };
}

/** The first times that suit all these people in the next ten school days (a month at most). */
export async function findTimes(supabase: Client, setup: YearSetup, staff: string[], minutes: number, except?: string, now = Date.now()): Promise<FreeTime[]> {
  const first = local(now).date;
  const days: string[] = [];
  for (let i = 0; i <= 30 && days.length < 10; i++) if (schoolDay(nextDate(first, i), setup)) days.push(nextDate(first, i));
  if (!days.length) return [];
  const busy = await loadBusy(supabase, staff, days[0], days[days.length - 1], except);
  return freeTimes([...new Set(staff)], busy, days, meetingWindow(setup), minutes, now);
}

/** The meeting of an escalation: the one still open, otherwise the newest. */
export async function meetingOfWarning(supabase: Client, warning: string): Promise<MeetingRow | undefined> {
  const { data, error } = await supabase.from("meetings").select("id, status").eq("warning_id", warning).order("created_at", { ascending: false });
  if (error) throw new Error(`The meeting could not be read: ${error.message}`);
  const open = data.find((m) => m.status === "proposed" || m.status === "confirmed") ?? data[0];
  return open && loadMeeting(supabase, open.id);
}

/** May this person schedule the meeting? The same rule as app.schedules_escalation(), which decides. */
export const schedulesMeeting = (w: WarningRow, user: CurrentUser): boolean =>
  w.staff_id !== user.id && !w.cancelled_at && !w.hr_text && ((w.level === 3 && w.issuer_role === "PRINCIPAL" && !w.outcome && w.acts) || w.acts_hr);
