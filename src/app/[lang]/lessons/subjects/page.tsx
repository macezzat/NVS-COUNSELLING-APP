import { Suspense } from "react";
import { buttonLight, input } from "@/components/attendance/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { SubjectTable } from "@/components/duty/SubjectTable";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { reachedLimit, subjectLimits } from "@/lib/lessons/follow-up";
import { loadSubjectAttendance } from "@/lib/lessons/follow-up-load";
import { lessonAccess } from "@/lib/lessons/load";
import { createClient } from "@/lib/supabase/server";

/** Absence and lateness per subject in a building; by default only the students who reached a limit. */
async function SubjectsContent({ searchParams }: PageProps<"/[lang]/lessons/subjects">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [d, s] = [t.duty, t.lessons];
  const current = await currentSetup();
  const access = lessonAccess(user);
  const buildings = (current?.setup.buildings ?? []).filter((b) => access.reads(b.code));
  const params = await searchParams;
  const building = buildings.find((b) => b.code === params.building) ?? buildings[0];
  if (!current || !building) return <NoAccess user={user} text={current ? d.noAccess : s.noYear} />;
  const classes = current.setup.classes.filter((c) => c.buildingCode === building.code);
  const cls = classes.find((c) => c.code === params.class);
  // The form always sends "shown", so an empty tick box is a choice and not the first visit.
  const onlyReached = params.shown ? params.reached === "1" : true;
  const { targets } = current.setup;
  const hasLimits = subjectLimits(targets, 1).unexcused.length > 0;
  const all = await loadSubjectAttendance(await createClient(), building.code, { classCode: cls?.code });
  const reached = (r: (typeof all)[number]) => {
    const l = subjectLimits(targets, r.weekly);
    return Math.max(reachedLimit(r.unexcused, l.unexcused), reachedLimit(r.excused, l.excused));
  };
  const rows = (onlyReached ? all.filter((r) => reached(r) > 0) : all).sort((a, b) => reached(b) - reached(a));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{d.subjectsTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{d.subjectsIntro}</p>
        <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
          <input type="hidden" name="shown" value="1" />
          {buildings.length > 1 ? (
            <label className="flex flex-col text-sm">
              {s.building}
              <select name="building" defaultValue={building.code} className={input}>
                {buildings.map((b) => (
                  <option key={b.code}>{b.code}</option>
                ))}
              </select>
            </label>
          ) : (
            <input type="hidden" name="building" value={building.code} />
          )}
          <label className="flex flex-col text-sm">
            {s.class}
            <select name="class" defaultValue={cls?.code ?? ""} className={input}>
              <option value="">{d.allClasses}</option>
              {classes.map((c) => (
                <option key={c.code}>{c.code}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" name="reached" value="1" defaultChecked={onlyReached} className="size-5" />
            {d.onlyReached}
          </label>
          <button type="submit" className={buttonLight}>
            {s.show}
          </button>
        </form>
        {!hasLimits && <p className="mt-3 text-sm text-nvs-red">{d.noLimits}</p>}
        {rows.length ? (
          <SubjectTable rows={rows} targets={targets} d={d} s={s} locale={locale} students />
        ) : (
          <LeafCard className="mt-4">
            <p data-testid="none-subjects">{d.subjectsNone}</p>
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function SubjectsPage(props: PageProps<"/[lang]/lessons/subjects">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SubjectsContent {...props} />
    </Suspense>
  );
}
