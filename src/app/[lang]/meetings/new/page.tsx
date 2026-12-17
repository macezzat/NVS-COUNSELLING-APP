import Link from "next/link";
import { Suspense } from "react";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { levelTitle, personName } from "@/components/duty/text";
import { MeetingForm, type Group } from "@/components/meetings/MeetingForm";
import { PageLoading } from "@/components/PageLoading";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadWarning } from "@/lib/lessons/follow-up-load";
import { loadDirectory, schedulesMeeting } from "@/lib/meetings/load";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Calls a meeting. `?warning=` is the meeting about an escalation (the Principal, or HR). */
async function NewMeetingContent({ searchParams }: PageProps<"/[lang]/meetings/new">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const { warning } = await searchParams;
  const [m, ar] = [t.meetings, locale === "ar"];
  const supabase = await createClient();
  const w = typeof warning === "string" && UUID.test(warning) ? await loadWarning(supabase, warning) : undefined;
  if (warning !== undefined && (!w || !schedulesMeeting(w, user))) return <NoAccess user={user} text={m.noEscalation} />;
  const [staff, current] = await Promise.all([loadDirectory(supabase), currentSetup()]);
  const people = staff.map((s) => ({ id: s.staff_id, name: personName(ar, s.name_en, s.name_ar), posts: (ar ? s.posts_ar : s.posts_en) ?? "" })).sort((a, b) => a.name.localeCompare(b.name, locale));
  const groups: Group[] = [
    ...Object.entries(m.groups).map(([role, label]) => ({ key: role, label, people: staff.filter((s) => s.roles.includes(role)).map((s) => s.staff_id) })),
    ...(current?.setup.departments ?? []).map((d) => ({
      key: `D_${d.code}`,
      label: fill(m.departmentGroup, { name: (ar && d.nameAr) || d.nameEn }),
      people: staff.filter((s) => s.departments.includes(d.code)).map((s) => s.staff_id),
    })),
  ].filter((g) => g.people.some((id) => id !== user.id));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <Link href={w ? `/${locale}/warnings/${w.id}` : `/${locale}/calendar`} className="text-sm underline">
          {w ? m.openEscalation : m.back}
        </Link>
        <div>
          <h1 className="text-2xl font-medium">{w ? m.escalation : m.newMeeting}</h1>
          <p className="mt-1 text-sm text-nvs-grey">
            {w ? fill(m.newEscalationIntro, { name: personName(ar, w.staff_en, w.staff_ar), title: levelTitle(t.duty, w.level), week: w.week_start }) : m.newIntro}
          </p>
        </div>
        <MeetingForm {...{ m, people, groups }} lang={locale} me={user.id} weekdays={t.year.weekdays} today={isoToday()} warning={w?.id} about={w?.staff_id} note={t.signature.note} />
      </main>
    </AppShell>
  );
}

export default function NewMeetingPage(props: PageProps<"/[lang]/meetings/new">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewMeetingContent {...props} />
    </Suspense>
  );
}
