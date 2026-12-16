import { redirect } from "next/navigation";
import { Suspense } from "react";
import { dateParam, percent, stamp } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { attendanceAccess, loadProgress, loadRegisterDay } from "@/lib/attendance/load";
import { rates, STATUSES } from "@/lib/attendance/rules";
import { addCounts, emptyCounts, summarise } from "@/lib/attendance/summary";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";

const cell = "border border-gray-400 p-1 align-top";
const noBreak = (iso: string) => iso.replaceAll("-", "‑");

/** The attendance checker's 8:00 report to the Head of Office: figures only, no student names. */
async function ReportContent({ searchParams }: PageProps<"/[lang]/attendance/print/report">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  if (!attendanceAccess(user).schoolWide) redirect(`/${locale}/not-authorised`);
  const params = await searchParams;
  const current = await currentSetup();
  const today = isoToday();
  const date = dateParam(params.date, today);
  if (!current || date > today || !isTeachingDay(date, current.setup)) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{current ? t.attendance.noDay : t.attendance.noYear}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const supabase = await createClient();
  const [day, progress, { data: report }] = await Promise.all([
    loadRegisterDay(supabase, current.yearId, current.setup.classes.map((c) => c.code), date),
    loadProgress(supabase, date),
    supabase.from("attendance_reports").select("id, reported_at").eq("academic_year_id", current.yearId).eq("on_date", date).maybeSingle(),
  ]);
  const signed = report ? await loadSigned(supabase, "attendance_reports", [report.id]) : [];
  const rows = summarise(current.setup, day, progress);
  const total = rows.reduce((sum, r) => addCounts(sum, r.counts), emptyCounts());
  const rate = rates(total);
  const E = en.attendance;
  const A = ar.attendance;
  const target = (code: string, template: string) => {
    const v = current.setup.targets.find((x) => x.code === code)?.valueNumber ?? null;
    return v === null ? "" : ` (${fill(template, { value: percent(v) })})`;
  };
  const both = (e: string, a: string) => (
    <>
      {e}
      <span className="ar block">{a}</span>
    </>
  );
  const now = date === today ? clock(schoolMinutes()) : null;

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-report">
          <PrintHeader title={`${E.reportTitle}: ${noBreak(date)}`} titleAr={`${A.reportTitle}: ⁦${noBreak(date)}⁩`} />
          <div className="mb-2">
            {report
              ? both(fill(E.reportedAt, { time: stamp(report.reported_at) }), fill(A.reportedAt, { time: stamp(report.reported_at) }))
              : both(E.notReported, A.notReported)}
            {now && both(fill(E.printedAt, { time: now }), fill(A.printedAt, { time: now }))}
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className={cell}>{both(E.building, A.building)}</th>
                <th className={cell}>{both(E.notCompleted, A.notCompleted)}</th>
                <th className={cell}>{both(E.busCheck, A.busCheck)}</th>
                <th className={cell}>{both(E.students, A.students)}</th>
                {STATUSES.map((k) => (
                  <th key={k} className={cell}>
                    {both(E.statuses[k], A.statuses[k])}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code}>
                  <td className={cell}>{r.code}</td>
                  <td className={cell}>{r.classes === 0 ? "-" : r.open.length ? r.open.join(", ") : both(E.allCompleted, A.allCompleted)}</td>
                  <td className={cell}>{!r.hasBus ? "-" : r.busCompletedAt ? stamp(r.busCompletedAt) : both(E.busNotDone, A.busNotDone)}</td>
                  <td className={cell}>{r.counts.total}</td>
                  {STATUSES.map((k) => (
                    <td key={k} className={cell}>
                      {r.counts[k]}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className={cell} colSpan={3}>
                  {both(E.total, A.total)}
                </td>
                <td className={cell}>{total.total}</td>
                {STATUSES.map((k) => (
                  <td key={k} className={cell}>
                    {total[k]}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <div className="mt-3">
            {both(
              `${E.absenceRate}: ${percent(rate.absence)}${target("RATE_ABSENCE", E.targetMax)}`,
              `${A.absenceRate}: ${percent(rate.absence)}${target("RATE_ABSENCE", A.targetMax)}`,
            )}
            {both(`${E.lateRate}: ${percent(rate.late)}${target("RATE_LATE", E.targetMax)}`, `${A.lateRate}: ${percent(rate.late)}${target("RATE_LATE", A.targetMax)}`)}
          </div>
          <p className="mt-2 text-[8pt]">{both(E.figuresNote, A.figuresNote)}</p>
          <SignedFoot signed={[signed.at(-1)]} />
        </section>
      </main>
    </AppShell>
  );
}

export default function ReportPage(props: PageProps<"/[lang]/attendance/print/report">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ReportContent {...props} />
    </Suspense>
  );
}
