import Link from "next/link";
import { stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import type { FollowUpCase } from "@/lib/followup/load";
import { missingContacts } from "@/lib/followup/rules";
import { type FollowupStrings, pick } from "./ContactItem";

export const caseTitle = (f: FollowupStrings, c: { kind: string; reached: number; term: number }) =>
  fill(pick(f.kinds, c.kind), { n: c.reached, term: c.term });

/** One case in a list, with what is still missing in red. */
export function CaseLine({ c, f, locale, showStudent = true }: { c: FollowUpCase; f: FollowupStrings; locale: string; showStudent?: boolean }) {
  const missing = c.status === "open" ? missingContacts(c) : [];
  return (
    <li data-testid={`case-${c.student.no}`} className={`rounded-leaf border bg-white p-4 text-sm ${missing.length ? "border-nvs-red" : "border-nvs-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {showStudent && (
            <p className="font-medium">
              {locale === "ar" ? c.student.nameAr : c.student.nameEn} <bdi className="font-normal text-nvs-grey">{c.student.classCode}</bdi>
            </p>
          )}
          <p>{caseTitle(f, c)}</p>
          <p className="text-nvs-grey">
            {fill(f.reachedOn, { date: c.reached_on })}
            {c.closed_at && ` · ${fill(f.closedOn, { date: stampDate(c.closed_at) })}`}
          </p>
          {missing.map((m) => (
            <p key={m} className="text-nvs-red" data-testid="missing">{f.missing[m]}</p>
          ))}
          {c.status === "open" && !missing.length && <p>{f.contactsDone}</p>}
        </div>
        <Link href={`/${locale}/followup/${c.id}`} className="rounded-full border border-nvs-blue px-4 py-2">{f.show}</Link>
      </div>
    </li>
  );
}
