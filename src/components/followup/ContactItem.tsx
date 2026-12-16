import Link from "next/link";
import { cancelContact, updateContact } from "@/app/[lang]/contacts/actions";
import { button, buttonLight, input } from "@/components/attendance/text";
import { fill, isolateDates } from "@/components/control/text";
import type en from "@/i18n/dictionaries/en.json";
import type { Contact } from "@/lib/followup/load";
import { SignNote } from "@/components/signature/Signed";

export type FollowupStrings = (typeof en)["followup"];
export const pick = (map: object, key: string) => (map as Record<string, string>)[key] ?? key;

/** One entry of the contact log. `back` is the page the forms return to; `writes` shows them. */
export function ContactItem({ c, f, locale, today, writes, back, showStudent = true }: {
  c: Contact; f: FollowupStrings; locale: string; today: string; writes: boolean; back: string; showStudent?: boolean;
}) {
  const open = c.status === "open" && !c.cancelled_at;
  const overdue = open && c.followup_on !== null && c.followup_on < today;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="id" value={c.id} />
    </>
  );
  return (
    <li data-testid={`contact-${c.student.no}`} className={`rounded-leaf border bg-white p-4 text-sm ${overdue ? "border-nvs-red" : "border-nvs-line"} ${c.cancelled_at ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0">
          <bdi>{c.on_date}</bdi> <bdi>{c.at_time}</bdi>
          {showStudent && (
            <>
              {" · "}
              <Link href={`/${locale}/students/${c.student.no}`} className="font-medium underline">
                {locale === "ar" ? c.student.nameAr : c.student.nameEn}
              </Link>{" "}
              <bdi className="text-nvs-grey">{c.student.classCode}</bdi>
            </>
          )}
        </p>
        <span data-testid="contact-state" className={`rounded-full px-3 py-1 text-xs font-medium ${open ? "border border-nvs-blue" : "bg-gray-100"}`}>
          {c.cancelled_at ? fill(f.cancelled, { reason: c.cancel_reason ?? "" }) : pick(f.contactStates, c.status)}
        </span>
      </div>
      <p className="mt-1">
        {pick(f.directions, c.direction)} · {pick(f.channels, c.channel)} · {pick(f.reasons, c.reason)} · <bdi>{c.person}</bdi> · <strong className="font-medium">{pick(f.outcomes, c.outcome)}</strong>
      </p>
      {c.given_reason && <p className="mt-1">{f.givenReason}: <bdi>{c.given_reason}</bdi></p>}
      {c.summary && <p className="mt-1">{f.summary}: <bdi>{c.summary}</bdi></p>}
      {c.action_taken && <p className="mt-1">{f.actionTaken}: <bdi>{c.action_taken}</bdi></p>}
      {c.action_needed && open && <p className="mt-1 font-medium">{f.actionNeeded}</p>}
      {c.followup_on && (
        <p className={`mt-1 ${overdue ? "font-medium text-nvs-red" : ""}`}>
          {overdue ? f.overdue : f.followupOn}: <bdi>{c.followup_on}</bdi>
        </p>
      )}
      {c.followup_result && <p className="mt-1 whitespace-pre-line">{f.followupResult}: <bdi>{isolateDates(c.followup_result)}</bdi></p>}
      <p className="mt-1 text-xs text-nvs-grey">
        {f.by}: {c.by_counsellor ? f.byWho.counsellor : f.byWho.supervisor}
        {c.counsellor_informed !== "not_needed" && ` · ${f.counsellorInformed}: ${pick(f.informed, c.counsellor_informed)}`}
      </p>
      {writes && !c.cancelled_at && (
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {open && (
            <details className="w-full sm:w-auto">
              <summary className="cursor-pointer underline">{f.addFollowup}</summary>
              <form action={updateContact} className="mt-2 flex flex-wrap items-end gap-3">
                {hidden}
                <label className="flex flex-col gap-1">
                  {f.followupResult}
                  <input type="text" name="result" required maxLength={500} className={input} />
                </label>
                <label className="flex flex-col gap-1">
                  {f.nextDate}
                  <input type="date" name="next" min={today} className={input} />
                </label>
                <button type="submit" name="intent" value="close" className={button}>{f.closeContact}</button>
                <button type="submit" name="intent" value="keep" className={buttonLight}>{f.keepOpen}</button>
                <SignNote className="w-full" />
              </form>
            </details>
          )}
          <details className="w-full sm:w-auto">
            <summary className="cursor-pointer underline">{f.cancelContact}</summary>
            <form action={cancelContact} className="mt-2 flex flex-wrap items-end gap-3">
              {hidden}
              <label className="flex flex-col gap-1">
                {f.cancelReason}
                <input type="text" name="reason" required maxLength={300} className={input} />
              </label>
              <button type="submit" className={buttonLight}>{f.cancelContact}</button>
              <SignNote className="w-full" />
            </form>
          </details>
        </div>
      )}
    </li>
  );
}
