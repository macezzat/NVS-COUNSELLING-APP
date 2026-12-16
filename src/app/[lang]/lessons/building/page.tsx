import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input, stamp } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { LESSON_STATE_CLASS } from "@/components/lessons/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess } from "@/lib/attendance/load";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { lessonAccess, loadBuildingChecks, loadLessons } from "@/lib/lessons/load";
import { CHECK_RESULTS, lessonLimits, lessonQuery, type CheckKind } from "@/lib/lessons/rules";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { recordCheck } from "../actions";
import { SignNote } from "@/components/signature/Signed";

/** Lesson attendance of a building: students to look for first, then every class by period. */
async function BuildingLessonsContent({ searchParams }: PageProps<"/[lang]/lessons/building">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const s = t.lessons;
  const ar = locale === "ar";
  const errors = s.errors as Record<string, string>;
  const results = s.results as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const access = lessonAccess(user);
  const buildings = (current?.setup.buildings ?? []).filter((b) => access.reads(b.code));
  const building = buildings.find((b) => b.code === params.building) ?? buildings[0];
  const today = isoToday();
  const date = dateParam(params.date, today);
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.buildingTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{s.buildingIntro}</p>
        <Flash ok={params.saved ? s.resultSaved : null} error={error} />
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{s.noYear}</LeafCard>);
  if (!building) return shell(<LeafCard className="mt-6">{s.noBuilding}</LeafCard>);

  const filter = (
    <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
      {buildings.length > 1 ? (
        <label className="flex flex-col text-sm">
          {s.building}
          <select name="building" defaultValue={building.code} className={input}>
            {buildings.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="building" value={building.code} />
      )}
      <label className="flex flex-col text-sm">
        {s.date}
        <input type="date" name="date" defaultValue={date} max={today} className={input} />
      </label>
      <button type="submit" className={buttonLight}>
        {s.show}
      </button>
    </form>
  );
  if (date > today || !isTeachingDay(date, current.setup)) {
    return shell(
      <>
        {filter}
        <LeafCard className="mt-4">{s.noDay}</LeafCard>
      </>,
    );
  }

  const supabase = await createClient();
  const classes = current.setup.classes.filter((c) => c.buildingCode === building.code);
  const [all, checks] = await Promise.all([loadLessons(supabase, current.setup, date), loadBuildingChecks(supabase, current.yearId, classes.map((c) => c.code), date)]);
  const lessons = all.filter((l) => l.building_code === building.code);
  const periods = [...new Set(lessons.map((l) => l.period))].sort((a, b) => a - b);
  const limit = lessonLimits(current.setup.targets).check;
  const canCheck = access.checks(building.code);
  const open = checks.filter((c) => !c.result);
  const done = checks.filter((c) => c.result);
  const head = "border border-nvs-blue bg-nvs-blue p-2 text-start font-medium text-white";

  const item = (c: (typeof checks)[number]) => {
    const kind = c.kind as CheckKind;
    const classCode = c.lesson_registers.class_code;
    const opened = schoolMinutes(new Date(c.opened_at));
    const overdue = !c.result && limit !== null && (date < today || schoolMinutes() >= opened + limit);
    const form = (
      <form action={recordCheck} className="mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="lang" value={locale} />
        <input type="hidden" name="building" value={building.code} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="check" value={c.id} />
        <label className="flex flex-col gap-1 text-sm">
          {s.result}
          <select name="result" defaultValue={c.result ?? ""} required className={`${input} max-w-full`}>
            <option value="" disabled>
              {s.chooseResult}
            </option>
            {CHECK_RESULTS[kind].map((r) => (
              <option key={r} value={r}>
                {results[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
          {s.note}
          <input type="text" name="note" defaultValue={c.result_note ?? ""} maxLength={300} className={input} />
        </label>
        <button type="submit" className={c.result ? buttonLight : button}>
          {s.saveResult}
        </button>
        <SignNote className="w-full" />
      </form>
    );
    return (
      <li key={c.id} data-testid={`check-${c.students.student_no}-P${c.lesson_registers.period}`} className={`rounded-leaf border bg-white p-4 text-sm ${!c.result ? "border-nvs-red" : "border-nvs-line"}`}>
        <p className="text-base font-medium">
          {ar ? c.students.name_ar : c.students.name_en} <bdi className="text-sm font-normal text-nvs-grey">{classCode}</bdi>
        </p>
        <p>
          {fill(s.period, { n: c.lesson_registers.period })}: {s.kinds[kind]}
        </p>
        {c.result ? (
          <p data-testid="check-result">
            <span className={c.result === "not_found" || c.result === "skipped" ? "font-medium text-nvs-red" : "font-medium"}>{results[c.result]}</span>
            {c.result_at && (
              <>
                {" · "}
                <bdi>{stamp(c.result_at)}</bdi>
              </>
            )}
            {c.result_note && ` · ${c.result_note}`}
          </p>
        ) : (
          <p className={overdue ? "text-nvs-red" : "text-nvs-grey"}>
            {fill(s.checkSince, { time: clock(opened) })}
            {limit !== null && kind === "missing" && ` · ${fill(s.checkBy, { time: clock(Math.min(opened + limit, 24 * 60 - 1)) })}`}
          </p>
        )}
        {kind === "register" && !c.result && (
          <p className="mt-2 text-nvs-grey">
            {s.registerHint}{" "}
            {attendanceAccess(user).sees(building.code) && (
              <Link className="text-nvs-blue underline" href={`/${locale}/attendance/${classCode}?date=${date}`}>
                {s.openRegister}
              </Link>
            )}
          </p>
        )}
        {canCheck && (c.result ? (
          <details className="mt-2">
            <summary className="cursor-pointer underline">{s.correctResult}</summary>
            {form}
          </details>
        ) : form)}
      </li>
    );
  };

  return shell(
    <>
      {filter}
      <h2 className="mt-5 text-lg font-medium">
        <bdi>{building.name}</bdi> · <bdi>{date}</bdi>
      </h2>

      <section className="mt-4">
        <h3 className="font-medium">{s.checksTitle}</h3>
        {!open.length ? (
          <LeafCard className="mt-2">
            <p data-testid="no-checks">{s.checksNone}</p>
          </LeafCard>
        ) : (
          <>
            {canCheck && <p className="mt-1 text-sm text-nvs-grey">{s.notFoundNote}</p>}
            <ul className="mt-2 space-y-3" data-testid="open-checks">
              {open.map(item)}
            </ul>
          </>
        )}
        {done.length > 0 && (
          <details className="mt-3" open={!!params.saved} data-testid="done-checks">
            <summary className="cursor-pointer text-sm">
              {s.checksDone}: {done.length}
            </summary>
            <ul className="mt-2 space-y-3">{done.map(item)}</ul>
          </details>
        )}
      </section>

      <section className="mt-8">
        <h3 className="font-medium">{s.gridTitle}</h3>
        {!lessons.length ? (
          <LeafCard className="mt-2">
            <p data-testid="no-timetable">{s.noTimetable}</p>
          </LeafCard>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse bg-white text-sm" data-testid="lesson-grid">
              <thead>
                <tr>
                  <th className={head}>{s.class}</th>
                  {periods.map((p) => (
                    <th key={p} className={head}>
                      {p}
                    </th>
                  ))}
                  <th className={head} />
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.code} data-testid={`row-${c.code}`}>
                    <th className="border border-nvs-line p-2 text-start font-medium">
                      <bdi>{c.code}</bdi>
                    </th>
                    {periods.map((p) => (
                      <td key={p} className="border border-nvs-line p-1.5 align-top">
                        {lessons
                          .filter((l) => l.class_code === c.code && l.period === p)
                          .map((l) => (
                            <Link
                              key={l.group_code}
                              href={`/${locale}/lessons/take?${lessonQuery(l)}&date=${date}`}
                              className={`mb-1 block min-w-28 rounded-lg px-2 py-1.5 text-xs ${LESSON_STATE_CLASS[l.state]}`}
                            >
                              <span className="block font-medium">
                                {ar && l.subject_ar ? l.subject_ar : l.subject_en}
                                {l.group_code && ` (${l.group_code})`}
                              </span>
                              <span className="block" data-testid="cell-state">
                                {s.states[l.state]}
                              </span>
                              {l.register_id && (l.absent > 0 || l.late > 0) && (
                                <span className="block">
                                  {fill(s.absentCount, { n: l.absent })} · {fill(s.lateCount, { n: l.late })}
                                </span>
                              )}
                            </Link>
                          ))}
                      </td>
                    ))}
                    <td className="border border-nvs-line p-2">
                      <Link href={`/${locale}/lessons/print?class=${c.code}&date=${date}`} className="text-xs underline">
                        {s.printDay}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>,
  );
}

export default function BuildingLessonsPage(props: PageProps<"/[lang]/lessons/building">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <BuildingLessonsContent {...props} />
    </Suspense>
  );
}
