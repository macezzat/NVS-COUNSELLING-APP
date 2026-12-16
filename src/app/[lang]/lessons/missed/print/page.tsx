import { Suspense } from "react";
import { dateParam, stamp } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { PageLoading } from "@/components/PageLoading";
import { Both, noBreak } from "@/components/print/Both";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import arText from "@/i18n/dictionaries/ar.json";
import enText from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { weekEnd, weekStart } from "@/lib/lessons/follow-up";
import { dutyAccess, loadMissed } from "@/lib/lessons/follow-up-load";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1 align-top text-start";

/** The weekly list on A4, one table per department the person may see. */
async function PrintMissedContent({ searchParams }: PageProps<"/[lang]/lessons/missed/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const current = await currentSetup();
  if (!current || !dutyAccess(user).missed) return <NoAccess user={user} text={current ? t.duty.noAccess : t.lessons.noYear} />;
  const week = weekStart(dateParam((await searchParams).week, isoToday()), current.setup.year.weekendDays);
  const rows = await loadMissed(await createClient(), week, weekEnd(week));
  const [E, A, LE, LA] = [enText.duty, arText.duty, enText.lessons, arText.lessons];
  const range = { from: noBreak(week), to: noBreak(weekEnd(week)) };
  const heads: [string, string][] = [
    [LE.date, LA.date], [LE.periodHead, LA.periodHead], [LE.class, LA.class], [LE.subject, LA.subject], [LE.teacher, LA.teacher], [E.statusHead, A.statusHead],
  ];

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-missed">
          <PrintHeader title={E.printWeekTitle} titleAr={A.printWeekTitle} />
          <p className="mb-3">
            <Both en={fill(E.week, range)} ar={fill(A.week, range)} />
          </p>
          {!rows.length && (
            <p>
              <Both en={E.noneWeek} ar={A.noneWeek} />
            </p>
          )}
          {[...new Set(rows.map((r) => r.department_code))].sort().map((code) => {
            const department = current.setup.departments.find((x) => x.code === code);
            return (
              <table key={code} className="mb-4 w-full border-collapse">
                <thead>
                  <tr>
                    <th colSpan={heads.length} className={`${cell} font-semibold`}>
                      {department?.nameEn ?? code} <span className="ar ms-2">{department?.nameAr}</span>
                    </th>
                  </tr>
                  <tr className="bg-gray-100">
                    {heads.map(([e, a]) => (
                      <th key={e} className={cell}>
                        <Both en={e} ar={a} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => r.department_code === code)
                    .map((r) => (
                      <tr key={r.id}>
                        <td className={`${cell} whitespace-nowrap`}>{r.on_date}</td>
                        <td className={cell}>{r.period}</td>
                        <td className={cell}>
                          {r.class_code}
                          {r.group_code && ` (${r.group_code})`}
                        </td>
                        <td className={cell}>
                          <Both en={r.subject_en} ar={r.subject_ar} />
                        </td>
                        <td className={cell}>
                          {r.staff_en.length ? (
                            r.staff_en.map((n, i) => (
                              <div key={n}>
                                <Both en={r.excused[i] ? `${n} (${E.excused})` : n} ar={r.excused[i] ? `${r.staff_ar[i]} (${A.excused})` : r.staff_ar[i]} />
                              </div>
                            ))
                          ) : (
                            <Both en={LE.noTeacher} ar={LA.noTeacher} />
                          )}
                        </td>
                        <td className={cell}>
                          {r.filled_at ? (
                            <Both
                              en={fill(E.filled, { time: stamp(r.filled_at), reason: r.late_reason ?? "" })}
                              ar={fill(A.filled, { time: stamp(r.filled_at), reason: "" }).replace(/: $/, "")}
                            />
                          ) : r.kind === "uncovered" ? (
                            <Both en={E.uncovered} ar={A.uncovered} />
                          ) : (
                            <Both en={E.notFilled} ar={A.notFilled} />
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            );
          })}
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintMissedPage(props: PageProps<"/[lang]/lessons/missed/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintMissedContent {...props} />
    </Suspense>
  );
}
