import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { LessonHead, LessonStatePill } from "@/components/lessons/Parts";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadLessons, type Lesson } from "@/lib/lessons/load";
import { lessonLimits, lessonQuery } from "@/lib/lessons/rules";
import { createClient } from "@/lib/supabase/server";
import { cancelCover, startCover } from "./actions";
import { SignNote } from "@/components/signature/Signed";

/** A teacher's lessons today, and finding a lesson to cover. */
async function MyLessonsContent({ searchParams }: PageProps<"/[lang]/lessons">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "lessons.take");
  const params = await searchParams;
  const s = t.lessons;
  const ar = locale === "ar";
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const today = isoToday();
  const schoolDay = !!current && isTeachingDay(today, current.setup);
  const lessons = schoolDay ? await loadLessons(await createClient(), current.setup, today) : [];
  const mine = lessons.filter((l) => l.mine || l.covering);
  const classes = [...new Set(lessons.map((l) => l.class_code))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const periods = [...new Set(lessons.map((l) => l.period))].sort((a, b) => a - b);
  const wanted = { cls: typeof params.class === "string" ? params.class : "", period: Number(params.period ?? 0) };
  const found = wanted.cls ? lessons.filter((l) => l.class_code === wanted.cls && l.period === wanted.period) : null;
  const minutes = current ? lessonLimits(current.setup.targets).record : null;
  const hidden = (l: Lesson) => (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="class" value={l.class_code} />
      <input type="hidden" name="period" value={l.period} />
      <input type="hidden" name="group" value={l.group_code} />
    </>
  );

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.title}</h1>
        {minutes !== null && <p className="mt-1 text-sm text-nvs-grey">{fill(s.intro, { minutes })}</p>}
        <SignNote className="mt-1" />
        <Flash ok={params.cancelled ? s.coverCancelled : null} error={error} />
        {!current ? (
          <LeafCard className="mt-6">{s.noYear}</LeafCard>
        ) : !schoolDay ? (
          <LeafCard className="mt-6">{s.noDay}</LeafCard>
        ) : !lessons.length ? (
          <LeafCard className="mt-6">
            <p data-testid="no-timetable">{s.noTimetable}</p>
          </LeafCard>
        ) : (
          <>
            <p className="mt-4 text-sm">
              <bdi>{today}</bdi>
            </p>
            {!mine.length && <LeafCard className="mt-3">{s.noneToday}</LeafCard>}
            <ul className="mt-3 space-y-3" data-testid="my-lessons">
              {mine.map((l) => (
                <li
                  key={lessonQuery(l)}
                  data-testid={`lesson-${l.class_code}-${l.period}${l.group_code ? `-${l.group_code}` : ""}`}
                  className={`rounded-leaf border bg-white p-4 ${l.state === "overdue" || l.state === "missed" ? "border-nvs-red" : l.state === "open" ? "border-nvs-blue" : "border-nvs-line"}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <LessonHead lesson={l} s={s} ar={ar} />
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <LessonStatePill lesson={l} s={s} />
                      {l.covering && <span className="rounded-full bg-gray-100 px-3 py-1 text-xs">{s.covering}</span>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm">
                      {l.register_id ? (
                        <>
                          {fill(s.absentCount, { n: l.absent })} · {fill(s.lateCount, { n: l.late })}
                        </>
                      ) : l.state === "open" || l.state === "not_started" ? (
                        fill(s.recordBy, { time: clock(l.recordBy) })
                      ) : null}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {l.covering && !l.mine && !l.register_id && (
                        <form action={cancelCover}>
                          {hidden(l)}
                          <button type="submit" className={buttonLight}>
                            {s.coverCancel}
                          </button>
                        </form>
                      )}
                      {l.state !== "not_started" ? (
                        <Link href={`/${locale}/lessons/take?${lessonQuery(l)}`} className={l.register_id ? buttonLight : button}>
                          {s.open}
                        </Link>
                      ) : l.group_code && l.mine ? (
                        <Link href={`/${locale}/lessons/group?${lessonQuery(l)}`} className={buttonLight}>
                          {s.groupEdit}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <LeafCard className="mt-8">
              <h2 className="font-medium">{s.coverTitle}</h2>
              <p className="mt-1 text-sm text-nvs-grey">{s.coverIntro}</p>
              <form method="get" className="mt-3 flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  {s.class}
                  <select name="class" defaultValue={wanted.cls} className={input}>
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {s.periodHead}
                  <select name="period" defaultValue={wanted.period || undefined} className={input}>
                    {periods.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className={buttonLight}>
                  {s.coverFind}
                </button>
              </form>
              {found && !found.length && (
                <p className="mt-3 text-sm" data-testid="cover-none">
                  {s.coverNone}
                </p>
              )}
              {!!found?.length && (
                <ul className="mt-4 space-y-3" data-testid="cover-found">
                  {found.map((l) => (
                    <li key={l.group_code} className="flex flex-wrap items-center justify-between gap-3 border-t border-nvs-line pt-3">
                      <LessonHead lesson={l} s={s} ar={ar} />
                      {l.mine || l.covering ? (
                        <Link href={`/${locale}/lessons/take?${lessonQuery(l)}`} className={buttonLight}>
                          {s.open}
                        </Link>
                      ) : (
                        <form action={startCover}>
                          {hidden(l)}
                          <button type="submit" className={button}>
                            {s.coverStart}
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </LeafCard>
          </>
        )}
      </main>
    </AppShell>
  );
}

export default function MyLessonsPage(props: PageProps<"/[lang]/lessons">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <MyLessonsContent {...props} />
    </Suspense>
  );
}
