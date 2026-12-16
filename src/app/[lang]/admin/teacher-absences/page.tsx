import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName } from "@/components/duty/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadLessonsToCover, loadTeachers } from "@/lib/lessons/follow-up-load";
import { createClient } from "@/lib/supabase/server";
import { recordTeacherAbsence, removeTeacherAbsence } from "../../warnings/actions";
import { SignNote } from "@/components/signature/Signed";

/** The substitutions officer records teacher absences and sees which lessons still need a cover. */
async function TeacherAbsencesContent({ searchParams }: PageProps<"/[lang]/admin/teacher-absences">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "cover.manage");
  const [d, s, ar] = [t.duty, t.lessons, locale === "ar"];
  const current = await currentSetup();
  if (!current) return <NoAccess user={user} text={s.noYear} />;
  const params = await searchParams;
  const errors = d.errors as Record<string, string>;
  const date = dateParam(params.date, isoToday());
  const supabase = await createClient();
  const [teachers, toCover, { data: absences }] = await Promise.all([
    loadTeachers(supabase),
    loadLessonsToCover(supabase, date),
    supabase.from("teacher_absences").select("id, staff_id, on_date, reason").eq("academic_year_id", current.yearId).gte("on_date", date).order("on_date").order("id").limit(500),
  ]);
  const name = (id: string) => {
    const x = teachers.find((y) => y.staff_id === id);
    return x ? personName(ar, x.name_en, x.name_ar) : "";
  };

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{d.absenceTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{d.absenceIntro}</p>
        <SignNote className="mt-1" />
        <Flash ok={params.saved ? d.absenceSaved : null} error={typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null} />
        <LeafCard className="mt-5">
          <form action={recordTeacherAbsence} className="grid gap-3 sm:grid-cols-2" data-testid="teacher-absence-form">
            <input type="hidden" name="lang" value={locale} />
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              {d.teacherLabel}
              <select name="teacher" required className={input}>
                {teachers.map((x) => (
                  <option key={x.staff_id} value={x.staff_id}>
                    {personName(ar, x.name_en, x.name_ar)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {d.from}
              <input type="date" name="from" defaultValue={date} required className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {d.to}
              <input type="date" name="to" defaultValue={date} required className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              {d.reason}
              <input name="reason" required maxLength={300} className={input} />
            </label>
            <div>
              <button type="submit" className={button}>
                {d.recordAbsence}
              </button>
            </div>
          </form>
        </LeafCard>

        <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            {s.date}
            <input type="date" name="date" defaultValue={date} className={input} />
          </label>
          <button type="submit" className={buttonLight}>
            {s.show}
          </button>
        </form>

        <section className="mt-5">
          <h2 className="text-lg font-medium">{fill(d.coverTitle, { date })}</h2>
          {!toCover.length ? (
            <p className="mt-2 text-sm" data-testid="nothing-to-cover">
              {d.coverNone}
            </p>
          ) : (
            <ul className="mt-3 space-y-2" data-testid="to-cover">
              {toCover.map((l) => (
                <li
                  key={`${l.class_code}-${l.period}-${l.group_code}`}
                  data-testid={`cover-${l.class_code}-P${l.period}`}
                  className={`rounded-leaf border bg-white p-3 text-sm ${l.covers_en.length || l.recorded ? "border-nvs-line" : "border-nvs-red"}`}
                >
                  <p className="font-medium">
                    {fill(s.period, { n: l.period })} · <bdi>{l.class_code}</bdi> ({l.building_code}) · {ar && l.subject_ar ? l.subject_ar : l.subject_en}
                    {l.group_code && ` (${l.group_code})`}
                  </p>
                  <p className="text-nvs-grey">
                    {l.teachers_en.length ? l.teachers_en.map((n, i) => personName(ar, n, l.teachers_ar[i])).join(ar ? "، " : ", ") : s.noTeacher}
                    {l.room && ` · ${fill(s.room, { room: l.room })}`}
                  </p>
                  <p className={l.covers_en.length || l.recorded ? "" : "text-nvs-red"}>
                    {l.covers_en.length
                      ? fill(s.coveredBy, { name: l.covers_en.map((n, i) => personName(ar, n, l.covers_ar[i])).join(ar ? "، " : ", ") })
                      : l.recorded
                        ? d.coverRecorded
                        : d.coverOpen}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-medium">{fill(d.absencesList, { date })}</h2>
          {!absences?.length ? (
            <p className="mt-2 text-sm" data-testid="no-teacher-absences">
              {d.absencesNone}
            </p>
          ) : (
            <ul className="mt-3 space-y-2" data-testid="teacher-absences">
              {absences.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-leaf border border-nvs-line bg-white p-3 text-sm">
                  <span>
                    <bdi>{a.on_date}</bdi> · <span className="font-medium">{name(a.staff_id)}</span> · {a.reason}
                  </span>
                  <form action={removeTeacherAbsence}>
                    <input type="hidden" name="lang" value={locale} />
                    <input type="hidden" name="id" value={a.id} />
                    <button type="submit" className="underline">
                      {d.removeAbsence}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </AppShell>
  );
}

export default function TeacherAbsencesPage(props: PageProps<"/[lang]/admin/teacher-absences">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TeacherAbsencesContent {...props} />
    </Suspense>
  );
}
