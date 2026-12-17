import { stamp, stampDate } from "@/components/attendance/text";
import { isolateDates } from "@/components/control/text";
import type en from "@/i18n/dictionaries/en.json";
import type { CalendarRow, MeetingRow } from "@/lib/meetings/load";

export type MeetingStrings = (typeof en)["meetings"];

/** The subject; a meeting about an escalation is named by the app, in the reader's language. */
export const meetingTitle = (m: MeetingStrings, row: Pick<MeetingRow, "kind" | "subject">) => (row.kind === "escalation" ? m.escalation : row.subject);

/** "10:00-10:30" */
export const span = (from: string, to: string) => `${stamp(from)}–${stamp(to)}`;

/** "Sunday, 2026-12-20" */
export const longDate = (iso: string, weekdays: string[], ar: boolean) => `${weekdays[new Date(`${iso}T00:00:00Z`).getUTCDay()]}${ar ? "،" : ","} ${ar ? isolateDates(iso) : iso}`;

export const stampLong = (iso: string, weekdays: string[], ar: boolean) => longDate(stampDate(iso), weekdays, ar);

/** Still to come. */
export const ahead = (iso: string, now = Date.now()) => Date.parse(iso) > now;

export const isOver = (m: Pick<MeetingRow, "ends_at">, now = Date.now()) => Date.parse(m.ends_at) <= now;

export function statusText(m: MeetingStrings, row: Pick<MeetingRow, "status" | "final_at" | "ends_at">): string {
  if (row.status === "confirmed" && isOver(row)) return m.status.over;
  if (row.status === "confirmed" && row.final_at) return m.status.final;
  return m.status[row.status as keyof MeetingStrings["status"]];
}

/** What an entry of one's own calendar is called. */
export function entryTitle(m: MeetingStrings, r: CalendarRow, ar: boolean): string {
  if (r.kind === "meeting") return r.escalation ? m.escalation : ar ? r.title_ar : r.title_en;
  if (r.kind === "duty_day") return m.duties[r.title_en as keyof MeetingStrings["duties"]] ?? r.title_en;
  const kind = m.kinds[r.kind as keyof MeetingStrings["kinds"]];
  const title = ar ? r.title_ar : r.title_en;
  if (r.kind === "cover") return `${kind}: ${title}`;
  return title || kind;
}

/** Notice given before a final time, in days and hours. */
export function noticeGiven(m: MeetingStrings, hours: number, fill: (t: string, v: Record<string, number>) => string): string {
  return hours < 24 ? fill(m.hoursN, { n: hours }) : fill(m.daysHoursN, { d: Math.floor(hours / 24), n: hours % 24 });
}
