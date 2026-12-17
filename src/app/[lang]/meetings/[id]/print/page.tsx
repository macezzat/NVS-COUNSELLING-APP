import { Suspense, type ReactNode } from "react";
import { stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { longDate, meetingTitle, noticeGiven, span, statusText, type MeetingStrings } from "@/components/meetings/text";
import { PageLoading } from "@/components/PageLoading";
import { Both, noBreak, Pair } from "@/components/print/Both";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell } from "@/components/shell/AppShell";
import { SignedFoot } from "@/components/signature/Signed";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import arText from "@/i18n/dictionaries/ar.json";
import enText from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { loadAllSuggestions, loadEarlierAnswers, loadMeeting, loadMeetingPeople } from "@/lib/meetings/load";
import { noticeHours } from "@/lib/meetings/rules";
import { loadSigned } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const cell = "border border-gray-400 px-1.5 py-1 align-top text-start";
const [E, A] = [enText.meetings, arText.meetings];

/** The notice of a meeting on A4: when it was sent, opened and answered, earlier requests, and the signatures. */
async function PrintMeetingContent({ params }: PageProps<"/[lang]/meetings/[id]/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const { id } = await params;
  const supabase = await createClient();
  const row = UUID.test(id) ? await loadMeeting(supabase, id) : undefined;
  if (!row) return <NoAccess user={user} text={t.meetings.notFound} />;
  const people = await loadMeetingPeople(supabase, id);
  const [earlier, suggestions, calls, answers] = await Promise.all([
    loadEarlierAnswers(supabase, id),
    loadAllSuggestions(supabase, id),
    loadSigned(supabase, "meetings", [id]),
    loadSigned(supabase, "meeting_people", people.map((p) => p.id)),
  ]);
  const about = people.find((p) => p.about);
  const day = stampDate(row.starts_at);
  const moment = (iso: string) => `${noBreak(stampDate(iso))}, ${stamp(iso)}`;
  const answer = (k: string) => <Pair en={E.answers[k as keyof MeetingStrings["answers"]]} ar={A.answers[k as keyof MeetingStrings["answers"]]} />;
  const given = noticeHours(row.sent_at, row.starts_at);
  const asked = (round: number, staff: string) =>
    suggestions
      .filter((s) => s.round === round && s.staff_id === staff)
      .map((s) => moment(s.starts_at))
      .join("; ");
  const line = (en: string, ar: string, value: ReactNode) => (
    <tr>
      <th className={`${cell} w-[34%] bg-gray-100 font-medium`}>
        <Pair en={en} ar={ar} />
      </th>
      <td className={cell}>{value}</td>
    </tr>
  );
  const part = (en: string, ar: string) => (
    <h2 className="mt-4 mb-1 flex break-after-avoid justify-between font-semibold">
      <span>{en}</span>
      <span className="ar">{ar}</span>
    </h2>
  );
  const head = (cols: [string, string][]) => (
    <thead>
      <tr className="bg-gray-100">
        {cols.map(([e, a]) => (
          <th key={e} className={`${cell} font-medium`}>
            <Both en={e} ar={a} />
          </th>
        ))}
      </tr>
    </thead>
  );

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9.5pt]" data-testid="print-meeting">
          <PrintHeader title={E.printTitle} titleAr={A.printTitle} />
          <table className="w-full border-collapse">
            <tbody>
              {about && line(E.printTo, A.printTo, <Pair en={about.name_en} ar={about.name_ar} />)}
              {line(E.subject, A.subject, row.kind === "escalation" ? <Pair en={meetingTitle(E, row)} ar={meetingTitle(A, row)} /> : <span dir="auto">{row.subject}</span>)}
              {line(
                E.printDateTime,
                A.printDateTime,
                <Pair en={`${noBreak(longDate(day, enText.year.weekdays, false))}, ${span(row.starts_at, row.ends_at)}`} ar={arText.year.weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()]} />,
              )}
              {line(E.place, A.place, <span dir="auto">{row.place}</span>)}
              {line(E.calledBy, A.calledBy, <Pair en={row.organiser_en} ar={row.organiser_ar} />)}
              {line(enText.duty.statusHead, arText.duty.statusHead, <Pair en={statusText(E, row)} ar={statusText(A, row)} />)}
              {line(E.printSent, A.printSent, moment(row.sent_at))}
              {about && line(E.printNoticeGiven, A.printNoticeGiven, <Pair en={noticeGiven(E, given, fill)} ar={noticeGiven(A, given, fill)} />)}
              {about && line(E.printSeen, A.printSeen, about.seen_at ? moment(about.seen_at) : "-")}
              {row.notes &&
                line(
                  E.notesHead,
                  A.notesHead,
                  <p className="whitespace-pre-line" dir="auto">
                    {row.notes}
                  </p>,
                )}
              {row.close_reason && line(E.declineReason, A.declineReason, <span dir="auto">{row.close_reason}</span>)}
            </tbody>
          </table>
          {row.status !== "cancelled" && row.status !== "lapsed" && (
            <div className="mt-3">
              <Both en={E.printText} ar={A.printText} />
            </div>
          )}

          {part(E.printPeople, A.printPeople)}
          <table className="w-full border-collapse">
            {head([[E.people, A.people], [`${E.required} / ${E.optional}`, `${A.required} / ${A.optional}`], [E.printAnswer, A.printAnswer]])}
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="break-inside-avoid">
                  <td className={cell}>
                    <Pair en={p.name_en} ar={p.name_ar} />
                  </td>
                  <td className={cell}>
                    <Pair en={p.required ? E.required : E.optional} ar={p.required ? A.required : A.optional} />
                  </td>
                  <td className={cell}>
                    {answer(p.answer)}
                    {p.answered_at && <span className="text-gray-600">{moment(p.answered_at)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {row.kind === "escalation" && earlier.length > 0 && (
            <>
              {part(E.printEarlier, A.printEarlier)}
              <table className="w-full border-collapse" data-testid="print-earlier">
                {head([[E.printDateTime, A.printDateTime], [E.printSent, A.printSent], [E.people, A.people], [E.printAnswer, A.printAnswer], [E.declineReason, A.declineReason]])}
                <tbody>
                  {earlier.map((e) => {
                    const times = asked(e.round, e.staff_id);
                    return (
                      <tr key={`${e.round}${e.staff_id}`} className="break-inside-avoid">
                        <td className={cell}>{moment(e.starts_at)}</td>
                        <td className={cell}>{moment(e.sent_at)}</td>
                        <td className={cell}>{people.find((p) => p.staff_id === e.staff_id)?.name_en}</td>
                        <td className={cell}>
                          <Both en={E.answers[e.answer as keyof MeetingStrings["answers"]]} ar={A.answers[e.answer as keyof MeetingStrings["answers"]]} />
                          {e.answered_at && <span className="text-gray-600">{moment(e.answered_at)}</span>}
                        </td>
                        <td className={cell}>
                          <span dir="auto">{e.reason}</span>
                          {times && (
                            <span className="block">
                              <Both en={`${E.printAsked}: ${times}`} ar={A.printAsked} />
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}

          <SignedFoot
            signed={[
              signedField(calls, row.final_at ? "final_at" : "sent_at"),
              ...people.map((p) => (p.answered_at ? signedField(answers.filter((a) => a.entity_id === p.id), "answered_at") : undefined)),
            ]}
          />
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintMeetingPage(props: PageProps<"/[lang]/meetings/[id]/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintMeetingContent {...props} />
    </Suspense>
  );
}
