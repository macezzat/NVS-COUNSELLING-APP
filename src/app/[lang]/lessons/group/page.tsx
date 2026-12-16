import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { LessonHead } from "@/components/lessons/Parts";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { findLesson, lessonKey, loadLessonRoster, loadLessons } from "@/lib/lessons/load";
import { createClient } from "@/lib/supabase/server";
import { saveGroup } from "../actions";
import { SignNote } from "@/components/signature/Signed";

/** The teacher of a group ticks its students once. */
async function GroupContent({ searchParams }: PageProps<"/[lang]/lessons/group">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "lessons.take");
  const query = await searchParams;
  const s = t.lessons;
  const ar = locale === "ar";
  const errors = s.errors as Record<string, string>;
  const error = typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null;
  const key = lessonKey((n) => query[n]);
  const current = await currentSetup();
  const supabase = await createClient();
  const lesson = current && findLesson(await loadLessons(supabase, current.setup, isoToday()), key);
  if (!key || !lesson?.mine || !lesson.group_code) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>
            <p data-testid="not-found">{s.errors.lesson_unknown}</p>
          </LeafCard>
        </main>
      </AppShell>
    );
  }
  const roster = await loadLessonRoster(supabase, isoToday(), key);
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <Link href={`/${locale}/lessons`} className="text-sm underline">
          {s.back}
        </Link>
        <h1 className="mt-2 text-2xl font-medium">{fill(s.groupTitle, { group: lesson.group_code })}</h1>
        <LessonHead lesson={lesson} s={s} ar={ar} />
        <p className="mt-2 text-sm text-nvs-grey">{s.groupIntro}</p>
        <Flash error={error} />
        <form action={saveGroup} className="mt-4">
          <input type="hidden" name="lang" value={locale} />
          <input type="hidden" name="class" value={lesson.class_code} />
          <input type="hidden" name="period" value={lesson.period} />
          <input type="hidden" name="group" value={lesson.group_code} />
          <ul className="space-y-2" data-testid="group-list">
            {roster.map((r) => (
              <li key={r.student_id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-leaf border border-nvs-line bg-white p-3 has-checked:border-nvs-blue" data-testid={`member-${r.student_no}`}>
                  <input type="checkbox" name="student" value={r.student_id} defaultChecked={r.in_group} className="size-5 accent-nvs-blue" />
                  <span className="min-w-0">
                    {ar ? r.name_ar : r.name_en}
                    {!r.in_group && (
                      <span className={`block text-xs ${r.other_group ? "text-nvs-grey" : "text-nvs-red"}`}>{r.other_group ? fill(s.groupOther, { group: r.other_group }) : s.groupNone}</span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="submit" className={`${button} mt-4`}>
            {s.groupSave}
          </button>
          <SignNote className="mt-2" />
        </form>
      </main>
    </AppShell>
  );
}

export default function LessonGroupPage(props: PageProps<"/[lang]/lessons/group">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <GroupContent {...props} />
    </Suspense>
  );
}
