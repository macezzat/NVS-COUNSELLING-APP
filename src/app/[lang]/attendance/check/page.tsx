import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input, percent, stamp } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess, eventFor, loadProgress, loadRegisterDay } from "@/lib/attendance/load";
import { rates, STATUSES } from "@/lib/attendance/rules";
import { addCounts, emptyCounts, summarise } from "@/lib/attendance/summary";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { reportAttendance } from "../actions";
import { SignNote } from "@/components/signature/Signed";

async function CheckContent({ searchParams }: PageProps<"/[lang]/attendance/check">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  if (!attendanceAccess(user).schoolWide) redirect(`/${locale}/not-authorised`);
  const params = await searchParams;
  const s = t.attendance;
  const statuses = s.statuses as Record<string, string>;
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const today = isoToday();
  const date = dateParam(params.date, today);
  const current = await currentSetup();
  const schoolDay = !!current && date <= today && isTeachingDay(date, current.setup);

  const supabase = await createClient();
  const [day, progress, { data: report }] = await Promise.all([
    current && schoolDay ? loadRegisterDay(supabase, current.yearId, current.setup.classes.map((c) => c.code), date) : null,
    schoolDay ? loadProgress(supabase, date) : [],
    supabase.from("attendance_reports").select("reported_at").eq("academic_year_id", current?.yearId ?? "00000000-0000-0000-0000-000000000000").eq("on_date", date).maybeSingle(),
  ]);
  const rows = current && day ? summarise(current.setup, day, progress) : [];
  const total = rows.reduce((sum, r) => addCounts(sum, r.counts), emptyCounts());
  const rate = rates(total);
  const target = (code: string) => {
    const v = current?.setup.targets.find((x) => x.code === code)?.valueNumber ?? null;
    return v === null ? "" : `(${fill(s.targetMax, { value: percent(v) })})`;
  };
  const deadline = current ? Math.min(...current.setup.buildings.map((b) => eventFor(current.setup, "ATT_DEADLINE", b.schedule) ?? Infinity)) : NaN;
  const cell = "border-b border-nvs-line px-3 py-2 text-start align-top";

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">{s.checkTitle}</h1>
            <p className="mt-1 text-sm text-nvs-grey">{s.checkIntro}</p>
          </div>
          <Link href={`/${locale}/attendance/print/report?date=${date}`} className={buttonLight}>
            {s.printReport}
          </Link>
        </div>
        <Flash ok={params.saved ? s.saved : null} error={error} />
        <form method="get" className="mt-5 flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            {s.date}
            <input type="date" name="date" defaultValue={date} max={today} className={input} />
          </label>
          <button type="submit" className={buttonLight}>
            {s.show}
          </button>
        </form>
        {!schoolDay ? (
          <LeafCard className="mt-4">{!current ? s.noYear : date > today ? s.future : s.noDay}</LeafCard>
        ) : (
          <>
            <LeafCard className="mt-4" accent={date === today && !report && rows.some((r) => r.open.length > 0)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p data-testid="report-state">{report ? fill(s.reportedAt, { time: stamp(report.reported_at) }) : s.notReported}</p>
                {!report && date === today && can(user, "attendance.check") && (
                  <form action={reportAttendance} className="text-sm">
                    <input type="hidden" name="lang" value={locale} />
                    <button type="submit" className={button}>
                      {s.report}
                    </button>
                    <p className="mt-1 text-nvs-grey">{fill(s.reportNote, { time: clock(deadline + 15) })}</p>
                    <SignNote className="mt-2" />
                  </form>
                )}
              </div>
              <p className="mt-3 text-sm" data-testid="rates">
                {s.absenceRate}: <bdi>{percent(rate.absence)}</bdi> {target("RATE_ABSENCE")} · {s.lateRate}: <bdi>{percent(rate.late)}</bdi> {target("RATE_LATE")}
              </p>
              <p className="mt-1 text-xs text-nvs-grey">{s.figuresNote}</p>
            </LeafCard>
            <div className="mt-4 overflow-x-auto rounded-leaf border border-nvs-line bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className={cell}>{s.building}</th>
                    <th className={cell}>{s.notCompleted}</th>
                    <th className={cell}>{s.busCheck}</th>
                    <th className={cell}>{s.students}</th>
                    {STATUSES.map((k) => (
                      <th key={k} className={cell}>
                        {statuses[k]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.code} data-testid={`check-${r.code}`}>
                      <td className={cell}>
                        <Link href={`/${locale}/attendance?building=${r.code}&date=${date}`} className="underline">
                          {r.code}
                        </Link>
                      </td>
                      <td className={cell} data-testid="open-classes">
                        {r.classes === 0 ? (
                          "-"
                        ) : r.open.length === 0 ? (
                          s.allCompleted
                        ) : (
                          <>
                            <span className="font-medium text-nvs-red">
                              <bdi>{r.open.join(", ")}</bdi>
                            </span>
                            <span className="block text-xs text-nvs-grey">{fill(s.completedOf, { done: r.classes - r.open.length, all: r.classes })}</span>
                          </>
                        )}
                      </td>
                      <td className={cell}>{!r.hasBus ? "-" : r.busCompletedAt ? fill(s.completedAt, { time: stamp(r.busCompletedAt) }) : s.busNotDone}</td>
                      <td className={cell}>{r.counts.total}</td>
                      {STATUSES.map((k) => (
                        <td key={k} className={cell}>
                          {r.counts[k]}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="font-medium">
                    <td className={cell} colSpan={3}>
                      {s.total}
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
            </div>
          </>
        )}
      </main>
    </AppShell>
  );
}

export default function CheckPage(props: PageProps<"/[lang]/attendance/check">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CheckContent {...props} />
    </Suspense>
  );
}
