import { Suspense, type ReactNode } from "react";
import { stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { issuerName, levelTitle, stateText } from "@/components/duty/text";
import { span, statusText } from "@/components/meetings/text";
import { PageLoading } from "@/components/PageLoading";
import { Both, noBreak, Pair } from "@/components/print/Both";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import arText from "@/i18n/dictionaries/ar.json";
import enText from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { weekEnd } from "@/lib/lessons/follow-up";
import { loadWarning, loadWarningLessons, recordMinutes } from "@/lib/lessons/follow-up-load";
import { meetingOfWarning } from "@/lib/meetings/load";
import { SignedPicture, SignedText } from "@/components/signature/Signed";
import { loadReceipts, loadSigned, type Signed } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const cell = "border border-gray-400 px-1 py-0.5 align-top text-start";
const SIGNATURES = ["HOD", "VICE_PRINCIPAL", "PRINCIPAL", "HR_HEAD"] as const;

/** A warning on A4, in the order of the school's Penalty / Consequence Report. */
async function PrintWarningContent({ params }: PageProps<"/[lang]/warnings/[id]/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const { id } = await params;
  const supabase = await createClient();
  const [current, w] = await Promise.all([currentSetup(), UUID.test(id) ? loadWarning(supabase, id) : undefined]);
  if (!current || !w) return <NoAccess user={user} text={t.duty.warningNotFound} />;
  const [lessons, entries, receipts, meeting] = await Promise.all([loadWarningLessons(supabase, id), loadSigned(supabase, "duty_warnings", [id]), loadReceipts(supabase, [id]), meetingOfWarning(supabase, id)]);
  const receipt = receipts.get(id);
  // Signatures come only from what each person did: the reply or the receipt, the decision, the HR action. The rest stays blank.
  const signedBy: Record<string, Signed | undefined> = {
    staff: signedField(entries, "reply") ?? (receipt && (await loadSigned(supabase, "acknowledgements", [receipt.id]))[0]),
    HR_HEAD: signedField(entries, "hr_at"),
    ...(w.issuer_role !== "HR_HEAD" ? { [w.issuer_role]: signedField(entries, "outcome_at") } : {}),
  };
  const [E, A, LE, LA] = [enText.duty, arText.duty, enText.lessons, arText.lessons];
  const minutes = recordMinutes(current.setup) ?? "";
  const week = { from: noBreak(w.week_start), to: noBreak(weekEnd(w.week_start)) };
  const level = String(w.level) as keyof typeof E.levels;
  // HR signs its own level and a case the Principal referred; with all four posts the rows are lower, to stay on one sheet.
  const signers = SIGNATURES.filter((s, i) => i < w.level || (s === "HR_HEAD" && w.outcome === "hr_referral"));
  const row = (en: string, ar: string, value: ReactNode) => (
    <tr>
      <th className={`${cell} w-[34%] bg-gray-100 font-medium`}>
        <Pair en={en} ar={ar} />
      </th>
      <td className={cell}>{value}</td>
    </tr>
  );
  const part = (k: keyof typeof E.printPart) => (
    <h2 className="mt-2 mb-0.5 flex break-after-avoid justify-between font-semibold">
      <span>{E.printPart[k]}</span>
      <span className="ar" dir="rtl">
        {A.printPart[k]}
      </span>
    </h2>
  );
  const written = (text: string | null, by?: ReactNode) =>
    text ? (
      <div className="break-inside-avoid border border-gray-400 px-2 py-1">
        <p className="whitespace-pre-line" dir="auto">
          {text}
        </p>
        {by}
      </div>
    ) : (
      <div className="h-10 break-inside-avoid border border-gray-400" />
    );
  const outcome = w.outcome as keyof typeof E.outcomes | null;

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[8.5pt]" data-testid="print-warning">
          <PrintHeader title={levelTitle(E, w.level)} titleAr={levelTitle(A, w.level)} />
          <table className="w-full border-collapse">
            <tbody>
              {row(E.staffMember, A.staffMember, <Pair en={w.staff_en} ar={w.staff_ar} />)}
              {row(E.department, A.department, <Pair en={w.department_en} ar={w.department_ar} />)}
              {row(E.issuedOn, A.issuedOn, stampDate(w.issued_at))}
              {row(E.issuedBy, A.issuedBy, <Pair en={fill(E.autoIssued, { role: issuerName(E, w.issuer_role) })} ar={fill(A.autoIssued, { role: issuerName(A, w.issuer_role) })} />)}
              {row(E.statusHead, A.statusHead, <Pair en={stateText(E, w)} ar={stateText(A, w)} />)}
            </tbody>
          </table>

          {part("task")}
          <table className="w-full border-collapse">
            <tbody>
              {row(E.printedTask, A.printedTask, <Pair en={E.taskText} ar={A.taskText} />)}
              {row(E.deadline, A.deadline, <Pair en={fill(E.deadlineText, { minutes })} ar={fill(A.deadlineText, { minutes })} />)}
              {row(E.weekHead, A.weekHead, `${week.from} / ${week.to}`)}
              {row(E.completion, A.completion, <Pair en={fill(E.completionText, { n: w.lessons })} ar={fill(A.completionText, { n: w.lessons })} />)}
            </tbody>
          </table>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="bg-gray-100">
                {(
                  [
                    [LE.date, LA.date], [LE.periodHead, LA.periodHead], [LE.class, LA.class], [LE.subject, LA.subject], [E.statusHead, A.statusHead],
                  ] as const
                ).map(([e, a]) => (
                  <th key={e} className={cell}>
                    <Pair en={e} ar={a} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lessons.map((l) => (
                <tr key={`${l.on_date}-${l.period}-${l.class_code}-${l.group_code}`}>
                  <td className={cell}>{l.on_date}</td>
                  <td className={cell}>{l.period}</td>
                  <td className={cell}>{l.class_code}</td>
                  <td className={cell}>
                    <Pair en={l.subject_en} ar={l.subject_ar} />
                  </td>
                  <td className={cell}>
                    {l.excused ? (
                      <Pair en={E.excused} ar={A.excused} />
                    ) : l.filled_at ? (
                      <Pair
                        en={fill(E.filled, { time: stamp(l.filled_at), reason: l.late_reason ?? "" })}
                        ar={fill(A.filled, { time: stamp(l.filled_at), reason: "" }).replace(/: $/, "")}
                      />
                    ) : (
                      <Pair en={E.notFilled} ar={A.notFilled} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {part("earlier")}
          <table className="w-full border-collapse">
            <tbody>{row(E.earlier, A.earlier, w.earlier || <Pair en={E.none} ar={A.none} />)}</tbody>
          </table>

          {part("action")}
          <div className="border border-gray-400 px-2 py-1">
            <Both en={`${fill(E.level, { n: w.level })}: ${E.levels[level]}. ${E.asks[level]}`} ar={`${fill(A.level, { n: w.level })}: ${A.levels[level]}. ${A.asks[level]}`} />
          </div>

          {part("reply")}
          {written(w.reply, w.reply_at && <p className="mt-1 text-gray-600">{stampDate(w.reply_at)}</p>)}

          {part("outcome")}
          {meeting && (
            <div className="border border-b-0 border-gray-400 px-2 py-1" data-testid="print-warning-meeting">
              <Pair
                en={`${enText.meetings.meetingHead}: ${noBreak(stampDate(meeting.starts_at))}, ${span(meeting.starts_at, meeting.ends_at)}, ${meeting.place}. ${statusText(enText.meetings, meeting)}`}
                ar={`${arText.meetings.meetingHead}: ${statusText(arText.meetings, meeting)}`}
              />
            </div>
          )}
          {written(
            [w.outcome_text, w.hr_text].filter(Boolean).join("\n") || null,
            <p className="mt-1 text-gray-600">
              {outcome && <Pair en={`${E.decision}: ${E.outcomes[outcome]}, ${stampDate(w.outcome_at!)}`} ar={`${A.decision}: ${A.outcomes[outcome]}`} />}
              {w.hr_at && <Pair en={`${E.hrTitle}, ${stampDate(w.hr_at)}`} ar={A.hrTitle} />}
            </p>,
          )}
          {w.cancelled_at && (
            <p className="mt-2 font-semibold">
              <Both
                en={fill(E.cancelledBy, { name: w.cancelled_en ?? "", date: stampDate(w.cancelled_at), reason: w.cancel_reason ?? "" })}
                ar={A.states.cancelled}
              />
            </p>
          )}

          <div className="break-inside-avoid">
            {part("sign")}
            <table className="w-full border-collapse">
              <tbody>
                {(
                  [
                    ["staff", E.staffMember, A.staffMember],
                    ...signers.map((r) => [r, enText.duty.signers[r], arText.duty.signers[r]] as const),
                  ] as const
                ).map(([k, e, a]) => {
                  const by = signedBy[k];
                  return (
                  <tr key={e}>
                    <th className={`${cell} w-[34%] bg-gray-100 font-medium`}>
                      <Pair en={e} ar={a} />
                    </th>
                    <td className={`${cell} ${signers.length > 3 ? "h-6.5" : "h-8"}`}>{by && <SignedPicture s={by} />}</td>
                    <td className={`${cell} w-[38%] text-gray-600`}>
                      {by ? (
                        <div className="text-[6.5pt] leading-tight">
                          <SignedText s={by} posts={false} />
                        </div>
                      ) : (
                        <>
                          {E.signDate} <span className="ar">{A.signDate}</span>
                        </>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintWarningPage(props: PageProps<"/[lang]/warnings/[id]/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintWarningContent {...props} />
    </Suspense>
  );
}
