/** A calendar file (.ics) for Outlook or a phone: a copy of the calendar at this moment. */
import { createHash } from "node:crypto";
import { local } from "./rules";

export interface IcsEvent {
  /** Stays the same when the file is downloaded again, so that the entry is updated and not doubled. */
  uid: string;
  start: number;
  end: number;
  allDay?: boolean;
  title: string;
  place?: string | null;
  text?: string | null;
  /** Counts the changes of a meeting. */
  sequence?: number;
}

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Lines of at most 75 bytes, never cutting a letter in two. */
export function fold(line: string): string {
  const out: string[] = [];
  let [part, size] = ["", 0];
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) {
      out.push(part);
      [part, size] = ["", 1];
    }
    part += ch;
    size += n;
  }
  return [...out, part].join("\r\n ");
}

/** The same id for the same kind of entry at the same time (lessons and duties have no id of their own). */
export const entryId = (...parts: string[]): string => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);

export function calendarFile(events: IcsEvent[], now: number, name: string): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//New Vision School//Student Counselling Office//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escape(name)}`];
  for (const e of events) {
    const day = (ms: number) => local(ms).date.replaceAll("-", "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@counselling.nvs`,
      `DTSTAMP:${utc(now)}`,
      ...(e.allDay ? [`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${day(e.end)}`, "TRANSP:TRANSPARENT"] : [`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`]),
      `SEQUENCE:${e.sequence ?? 0}`,
      `SUMMARY:${escape(e.title)}`,
      ...(e.place ? [`LOCATION:${escape(e.place)}`] : []),
      ...(e.text ? [`DESCRIPTION:${escape(e.text)}`] : []),
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
