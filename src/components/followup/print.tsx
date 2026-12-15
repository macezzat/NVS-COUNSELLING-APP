import { isolateDates } from "@/components/control/text";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import type { Contact } from "@/lib/followup/load";
import { pick } from "./ContactItem";

export const cell = "border border-gray-400 p-1 align-top";
/** A date that is not broken over two lines and keeps its order inside Arabic text. */
export const noBreak = (iso: string) => isolateDates(iso.replaceAll("-", "‑"));
export const E = en.followup;
export const A = ar.followup;

/** English with the Arabic under it, as on every printed form. */
export const both = (e: string, a: string) => (
  <>
    {e}
    <span className="ar block">{a}</span>
  </>
);
const word = (key: "directions" | "channels" | "reasons" | "outcomes" | "contactStates" | "byWho", v: string) => both(pick(E[key], v), pick(A[key], v));

/** The contact log columns of 04.5-FRM-02. */
export function ContactTable({ contacts, showStudent }: { contacts: Contact[]; showStudent: boolean }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-gray-100">
          <th className={cell}>{both(E.date, A.date)}</th>
          {showStudent && <th className={cell}>{both(E.student, A.student)}</th>}
          <th className={cell}>{both(E.direction, A.direction)}</th>
          <th className={cell}>{both(E.person, A.person)}</th>
          <th className={cell}>{both(E.reason, A.reason)}</th>
          <th className={cell}>{both(E.outcome, A.outcome)}</th>
          <th className={cell}>{both(E.summary, A.summary)}</th>
          <th className={cell}>{both(E.followupResult, A.followupResult)}</th>
          <th className={cell}>{both(E.by, A.by)}</th>
        </tr>
      </thead>
      <tbody>
        {contacts.map((c) => (
          <tr key={c.id} className={c.cancelled_at ? "line-through" : ""}>
            <td className={cell}>{noBreak(c.on_date)} {c.at_time}</td>
            {showStudent && (
              <td className={cell}>
                {c.student.nameEn}
                <span className="ar block" dir="rtl">{c.student.nameAr}</span>
                {c.student.classCode}
              </td>
            )}
            <td className={cell}>{word("directions", c.direction)}{word("channels", c.channel)}</td>
            <td className={cell}><bdi>{c.person}</bdi></td>
            <td className={cell}>{word("reasons", c.reason)}</td>
            <td className={cell}>{word("outcomes", c.outcome)}</td>
            <td className={cell}><bdi>{[c.given_reason, c.summary, c.action_taken].filter(Boolean).join("; ")}</bdi></td>
            <td className={cell}><bdi className="block whitespace-pre-line">{isolateDates([c.followup_on && c.status === "open" ? c.followup_on : null, c.followup_result].filter(Boolean).join("\n"))}</bdi>{word("contactStates", c.status)}</td>
            <td className={cell}>{word("byWho", c.by_counsellor ? "counsellor" : "supervisor")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
