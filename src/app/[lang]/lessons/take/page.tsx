import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash, MarkOption, StatusPill } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { LateOption } from "@/components/lessons/LateOption";
import { LessonHead, LessonStatePill } from "@/components/lessons/Parts";
import { checkPath } from "@/components/lessons/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { findLesson, lessonAccess, lessonKey, loadLessonRoster, loadLessons, type RosterRow } from "@/lib/lessons/load";
import { defaultMark, lessonNeedsReason, lessonQuery, type LessonStatus } from "@/lib/lessons/rules";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { saveLesson } from "../actions";
import { SignedLines, SignNote } from "@/components/signature/Signed";

/** One lesson's class list: the teacher (or the one covering) records it today; the building's staff read it. */
async function TakeContent({ searchParams }: PageProps<"/[lang]/lessons/take">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const query = await searchParams;
  const s = t.lessons;
  const ar = locale === "ar";
  const errors = s.errors as Record<string, string>;
  const error = typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null;
  const today = isoToday();
  const date = dateParam(query.date, today);
  const key = lessonKey((n) => query[n]);
  const current = await currentSetup();
  const supabase = await createClient();
  const lesson = current && findLesson(await loadLessons(supabase, current.setup, date), key);
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">{content}</main>
    </AppShell>
  );
  if (!key || !lesson || !lesson.visible) {
    return shell(
      <LeafCard>
        <p data-testid="not-found">{lesson ? s.errors.not_authorised : s.errors.lesson_unknown}</p>
      </LeafCard>,
    );
  }

  const own = (lesson.mine || lesson.covering) && date === today && lessonAccess(user).teaches;
  const started = lesson.state !== "not_started";
  const roster = await loadLessonRoster(supabase, date, key);
  const students = roster.filter((r) => r.in_group);
  const leftOut = roster.filter((r) => !r.in_group && !r.other_group).length;
  const editable = own && started && students.length > 0;
  const needsReason = lessonNeedsReason(lesson.times, schoolMinutes());
  const saved = !!lesson.register_id;
  const name = (r: RosterRow) => (ar ? r.name_ar : r.name_en);
  const morning = s.morning as Record<string, string>;
  const note = (r: RosterRow) => (r.left_earlier ? s.leftEarlier : r.morning && morning[r.morning] ? fill(morning[r.morning], { time: r.arrived_at?.slice(0, 5) ?? "" }) : null);
  const groupLink = `/${locale}/lessons/group?${lessonQuery(lesson)}`;

  const signed = lesson.register_id ? await loadSigned(supabase, "lesson_registers", [lesson.register_id]) : [];

  return shell(
    <>
      <Link href={own ? `/${locale}/lessons` : checkPath(locale, lesson.building_code, date)} className="text-sm underline">
        {own ? s.back : s.backBuilding}
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium">{fill(s.takeTitle, { class: lesson.class_code, period: lesson.period })}</h1>
          <LessonHead lesson={lesson} s={s} ar={ar} />
          <p className="text-sm text-nvs-grey">
            <bdi>{date}</bdi>
          </p>
        </div>
        <LessonStatePill lesson={lesson} s={s} />
      </div>
      <Flash ok={query.saved ? s.saved : query.group_saved ? s.groupSaved : null} error={error} />
      {!started && (
        <p className="mt-3 rounded-lg border border-nvs-line bg-white p-3 text-sm" data-testid="not-started">
          {fill(s.notStartedNote, { time: clock(lesson.times.start) })}
        </p>
      )}
      {lesson.group_code && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {!students.length && <p data-testid="group-empty">{lesson.mine ? s.groupEmpty : s.groupByTeacher}</p>}
          {students.length > 0 && leftOut > 0 && (
            <p className="text-nvs-red" data-testid="left-out">
              {fill(s.groupLeftOut, { n: leftOut })}
            </p>
          )}
          {own && lesson.mine && (
            <Link href={groupLink} className={students.length ? buttonLight : button}>
              {s.groupEdit}
            </Link>
          )}
        </div>
      )}
      {!own && <p className="mt-3 text-sm text-nvs-grey">{s.readOnly}</p>}
      {!own && !saved && started && (
        <p className="mt-1 text-sm" data-testid="not-recorded">
          {s.notRecordedYet}
        </p>
      )}
      {signed.length > 0 && (
        <div className="mt-3">
          <SignedLines items={lastPerPerson(signed).map((x) => ({ signed: x }))} />
        </div>
      )}
      {!roster.length && <LeafCard className="mt-4">{s.noStudents}</LeafCard>}

      {students.length > 0 && (editable || saved) && (
        <form action={saveLesson} className="mt-4">
          <input type="hidden" name="lang" value={locale} />
          <input type="hidden" name="class" value={lesson.class_code} />
          <input type="hidden" name="period" value={lesson.period} />
          <input type="hidden" name="group" value={lesson.group_code} />
          {editable && <p className="mb-2 text-sm text-nvs-grey">{s.lateNote}</p>}
          <ul className="space-y-2" data-testid="lesson-register">
            {students.map((r) => {
              const shown: LessonStatus = saved ? ((r.status ?? "present") as LessonStatus) : defaultMark({ status: r.morning }, r.left_earlier);
              const info = note(r);
              return (
                <li key={r.student_id} className="group rounded-leaf border border-nvs-line bg-white p-3" data-testid={`mark-${r.student_no}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0">
                      {name(r)}
                      {info && <span className="block text-xs text-nvs-grey">{info}</span>}
                      {r.minutes_late !== null && (
                        <span className="block text-xs text-nvs-grey" data-testid="minutes">
                          {fill(s.minutesLate, { n: r.minutes_late })}
                        </span>
                      )}
                    </span>
                    {editable ? (
                      <span className="flex flex-wrap gap-2" role="radiogroup" aria-label={name(r)}>
                        <input type="hidden" name={`o_${r.student_id}`} value={saved ? shown : ""} />
                        <input type="hidden" name={`q_${r.student_id}`} value={r.reason ?? ""} />
                        <MarkOption name={`s_${r.student_id}`} value="present" label={s.statuses.present} checked={shown === "present"} />
                        <MarkOption name={`s_${r.student_id}`} value="absent" label={s.statuses.absent} checked={shown === "absent"} />
                        <LateOption student={r.student_id} label={s.statuses.late} checked={shown === "late"} />
                      </span>
                    ) : (
                      <StatusPill status={shown} label={s.statuses[shown]} />
                    )}
                  </div>
                  {editable ? (
                    <label className="mt-2 hidden flex-col gap-1 text-sm group-has-[input[value=late]:checked]:flex">
                      {s.lateReason}
                      <input type="text" name={`r_${r.student_id}`} defaultValue={r.reason ?? ""} maxLength={300} className={input} />
                    </label>
                  ) : (
                    r.reason && <p className="mt-1 text-sm text-nvs-grey">{r.reason}</p>
                  )}
                </li>
              );
            })}
          </ul>
          {editable && (
            <div className="mt-4 space-y-4">
              {needsReason && (
                <label className="flex flex-col gap-1 text-sm" data-testid="late-reason">
                  {saved ? s.changeAfterEnd : s.afterEnd}
                  <input type="text" name="reason" required maxLength={300} aria-label={s.reason} className={input} />
                </label>
              )}
              <button type="submit" className={button}>
                {s.save}
              </button>
            </div>
          )}
          <SignNote className="mt-2" />
        </form>
      )}
    </>,
  );
}

export default function TakeLessonPage(props: PageProps<"/[lang]/lessons/take">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TakeContent {...props} />
    </Suspense>
  );
}
