import Link from "next/link";
import { button } from "@/components/attendance/text";
import type { CalendarRow } from "@/lib/meetings/load";
import { entryTitle, span, type MeetingStrings } from "./text";

const COLOUR: Record<string, string> = {
  lesson: "border-nvs-line bg-white",
  cover: "border-nvs-line bg-white",
  duty: "border-dashed border-nvs-line bg-white",
  duty_day: "border-dashed border-nvs-line bg-white",
  absence: "border-nvs-line bg-gray-200",
  own: "border-nvs-line bg-gray-100",
};
const MEETING: Record<string, string> = {
  confirmed: "border-nvs-blue bg-nvs-blue text-white",
  to_answer: "border-nvs-red bg-white",
  waiting: "border-dashed border-nvs-blue bg-white",
};

/** One entry of one's own calendar: time, what, where; a meeting opens its page. */
export function CalendarEntry({ m, r, ar, locale, remove }: { m: MeetingStrings; r: CalendarRow; ar: boolean; locale: string; remove?: React.ReactNode }) {
  const allDay = r.kind === "duty_day" || r.kind === "absence";
  const solid = r.kind === "meeting" && r.state === "confirmed";
  const body = (
    <>
      <span className={`block text-xs ${solid ? "text-white/80" : "text-nvs-grey"}`}>{allDay ? m.allDay : <bdi dir="ltr">{span(r.starts_at, r.ends_at)}</bdi>}</span>
      <span className="block break-words font-medium" dir="auto">
        {entryTitle(m, r, ar)}
      </span>
      {r.place && (
        <span className={`block text-xs ${solid ? "text-white/80" : "text-nvs-grey"}`} dir="auto">
          {r.place}
        </span>
      )}
      {r.kind === "meeting" && r.state !== "confirmed" && <span className="block text-xs font-medium text-nvs-red">{m.states[r.state as keyof MeetingStrings["states"]]}</span>}
    </>
  );
  const style = `block rounded-lg border px-3 py-2 text-sm ${r.kind === "meeting" ? MEETING[r.state ?? "waiting"] : COLOUR[r.kind]}`;
  return r.kind === "meeting" ? (
    <Link href={`/${locale}/meetings/${r.ref}`} className={`${style} hover:underline`} data-testid={`entry-meeting-${r.state}`}>
      {body}
    </Link>
  ) : (
    <div className={style} data-testid={`entry-${r.kind}`}>
      {body}
      {remove}
    </div>
  );
}

export const newMeetingButton = `${button} inline-block`;
