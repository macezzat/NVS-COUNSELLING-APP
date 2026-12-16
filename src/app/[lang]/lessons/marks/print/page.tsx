import { Suspense } from "react";
import { stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { PageLoading } from "@/components/PageLoading";
import { Both } from "@/components/print/Both";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import arText from "@/i18n/dictionaries/ar.json";
import enText from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { isoToday } from "@/lib/control/load";
import { deductionState, totalMarks } from "@/lib/lessons/follow-up";
import { dutyAccess, loadDeductions, type DeductionRow } from "@/lib/lessons/follow-up-load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1 align-top text-start";

/** Deductions approved by both, one line for a student, subject and term, on A4. */
async function PrintMarksContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  if (!dutyAccess(user).marks) return <NoAccess user={user} text={t.duty.noAccess} />;
  const supabase = await createClient();
  const approved = (await loadDeductions(supabase)).filter((r) => deductionState(r) === "approved");
  const signed = await loadSigned(supabase, "mark_deductions", approved.map((r) => r.id));
  const lines = new Map<string, DeductionRow[]>();
  for (const r of approved) {
    const key = `${r.student_no}|${r.subject_en}|${r.term}`;
    lines.set(key, [...(lines.get(key) ?? []), r]);
  }
  const [E, A, LE, LA] = [enText.duty, arText.duty, enText.lessons, arText.lessons];
  const last = (dates: (string | null)[]) => stampDate(dates.filter((x) => x !== null).sort().at(-1)!);

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-marks">
          <PrintHeader title={E.printMarksTitle} titleAr={A.printMarksTitle} />
          <p className="mb-2">{isoToday()}</p>
          {!lines.size ? (
            <p>
              <Both en={E.printMarksNone} ar={A.printMarksNone} />
            </p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  {(
                    [
                      ["#", ""], [LE.student, LA.student], [LE.class, LA.class], [LE.subject, LA.subject], [E.termHead, A.termHead],
                      [E.latesHead, A.latesHead], [E.marks, A.marks], [E.head, A.head], [E.senior, A.senior],
                    ] as const
                  ).map(([e, a]) => (
                    <th key={e} className={cell}>
                      <Both en={e} ar={a} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...lines.values()].map((rows, i) => {
                  const r = rows[0];
                  return (
                    <tr key={r.id}>
                      <td className={cell}>{i + 1}</td>
                      <td className={cell}>
                        <Both en={`${r.name_en} (${r.student_no})`} ar={r.name_ar} />
                      </td>
                      <td className={cell}>{r.class_code}</td>
                      <td className={cell}>
                        <Both en={r.subject_en} ar={r.subject_ar} />
                      </td>
                      <td className={cell}>{r.term}</td>
                      <td className={`${cell} whitespace-nowrap`}>{rows.map((x) => <div key={x.id}>{x.late_on}</div>)}</td>
                      <td className={`${cell} font-semibold`}>{totalMarks(rows)}</td>
                      <td className={cell}>
                        <Both en={r.head_en ?? ""} ar={r.head_ar ?? ""} />
                        {last(rows.map((x) => x.head_at))}
                      </td>
                      <td className={cell}>
                        <Both en={r.senior_en ?? ""} ar={r.senior_ar ?? ""} />
                        {last(rows.map((x) => x.senior_at))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {lines.size > 0 && (
            <>
              <p className="mt-2 font-semibold">
                <Both en={fill(E.totalApproved, { n: totalMarks(approved) })} ar={fill(A.totalApproved, { n: totalMarks(approved) })} />
              </p>
              <SignedFoot signed={lastPerPerson(signed)} />
            </>
          )}
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintMarksPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintMarksContent />
    </Suspense>
  );
}
