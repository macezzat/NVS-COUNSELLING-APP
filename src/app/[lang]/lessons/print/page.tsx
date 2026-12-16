import { Suspense } from "react";
import { dateParam, stamp } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { lessonAccess, loadLessonRoster, loadLessons, type RosterRow } from "@/lib/lessons/load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1 align-top";
const noBreak = (iso: string) => iso.replaceAll("-", "\u2011");

/** One class's lessons of a day on A4: every student by period, then who recorded what. */
async function PrintLessonsContent({ searchParams }: PageProps<"/[lang]/lessons/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const current = await currentSetup();
  const cls = current?.setup.classes.find((c) => c.code === params.class);
  if (!current || !cls || !lessonAccess(user).reads(cls.buildingCode)) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{t.attendance.errors.class_unknown}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const date = dateParam(params.date, isoToday());
  const supabase = await createClient();
  const lessons = (await loadLessons(supabase, current.setup, date)).filter((l) => l.class_code === cls.code);
  const rosters = await Promise.all(lessons.map((l) => loadLessonRoster(supabase, date, { classCode: cls.code, period: l.period, group: l.group_code })));
  const signed = await loadSigned(supabase, "lesson_registers", lessons.flatMap((l) => l.register_id ?? []));
  const students: RosterRow[] = rosters[0] ?? [];
  const periods = [...new Set(lessons.map((l) => l.period))];
  const E = en.lessons;
  const A = ar.lessons;
  const both = (e: string, a: string) => (
    <>
      {e}
      <span className="ar block">{a}</span>
    </>
  );
  /** The student's mark in a period: in the group they belong to, when the class is split. */
  const mark = (student: string, period: number) => {
    for (const [i, l] of lessons.entries()) {
      const r = l.period === period && l.register_id ? rosters[i].find((x) => x.student_id === student && x.in_group) : undefined;
      if (r) return { status: (r.status ?? "present") as keyof typeof E.letters, minutes: r.minutes_late };
    }
    return null;
  };

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-lessons">
          <PrintHeader
            title={`${E.printTitle}: ${cls.code}, ${noBreak(date)}`}
            titleAr={`${A.printTitle}: \u2066${cls.code}\u2069، \u2066${noBreak(date)}\u2069`}
          />
          {!lessons.length ? (
            <p>{both(E.noTimetable, A.noTimetable)}</p>
          ) : (
            <>
              <p className="mb-2">
                {both(`${E.printNote} ${fill(E.printedAt, { time: stamp(new Date().toISOString()) })}.`, `${A.printNote} ${fill(A.printedAt, { time: stamp(new Date().toISOString()) })}.`)}
              </p>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-gray-100">
                    <th className={`${cell} w-8`}>#</th>
                    <th className={cell}>{both(E.student, A.student)}</th>
                    <th className={`${cell} w-20`}>{both(E.morningHead, A.morningHead)}</th>
                    {periods.map((p) => (
                      <th key={p} className={`${cell} w-12 text-center`}>
                        {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {students.map((r, i) => (
                    <tr key={r.student_id}>
                      <td className={cell}>{i + 1}</td>
                      <td className={cell}>{both(r.name_en, r.name_ar)}</td>
                      <td className={cell}>
                        {r.morning && both(en.attendance.statuses[r.morning as keyof typeof en.attendance.statuses], ar.attendance.statuses[r.morning as keyof typeof ar.attendance.statuses])}
                      </td>
                      {periods.map((p) => {
                        const m = mark(r.student_id, p);
                        return (
                          <td key={p} className={`${cell} text-center ${m?.status === "absent" ? "font-semibold" : ""}`}>
                            {m && (
                              <>
                                {E.letters[m.status]} <span className="ar">{A.letters[m.status]}</span>
                                {m.minutes !== null && <span className="block">{m.minutes}</span>}
                              </>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="mt-4 w-full border-collapse">
                <thead>
                  <tr className="bg-gray-100">
                    <th className={`${cell} w-16`}>{both(E.periodHead, A.periodHead)}</th>
                    <th className={cell}>{both(E.subject, A.subject)}</th>
                    <th className={cell}>{both(E.teacher, A.teacher)}</th>
                    <th className={cell}>{both(en.attendance.state, ar.attendance.state)}</th>
                  </tr>
                </thead>
                <tbody>
                  {lessons.map((l) => (
                    <tr key={`${l.period}-${l.group_code}`}>
                      <td className={cell}>
                        {l.period}
                        <span className="block whitespace-nowrap">
                          {clock(l.times.start)}-{clock(l.times.end)}
                        </span>
                      </td>
                      <td className={cell}>
                        {both(l.subject_en, l.subject_ar)}
                        {l.group_code && <bdi>{l.group_code}</bdi>}
                      </td>
                      <td className={cell}>
                        {l.teachers_en.length ? both(l.teachers_en.join(", "), l.teachers_ar.filter(Boolean).join("، ")) : both(E.noTeacher, A.noTeacher)}
                        {l.covers_en.length > 0 &&
                          both(fill(E.coveredBy, { name: l.covers_en.join(", ") }), fill(A.coveredBy, { name: l.covers_en.map((n, i) => l.covers_ar[i] || n).join("، ") }))}
                      </td>
                      <td className={cell}>
                        {both(E.states[l.state], A.states[l.state])}
                        {l.saved_at && <bdi>{stamp(l.saved_at)}</bdi>}
                        {l.late_reason && <span className="block">{l.late_reason}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <SignedFoot signed={lastPerPerson(signed)} />
            </>
          )}
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintLessonsPage(props: PageProps<"/[lang]/lessons/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintLessonsContent {...props} />
    </Suspense>
  );
}
