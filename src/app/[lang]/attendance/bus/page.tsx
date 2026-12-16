import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, stamp } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { eventFor, loadProgress } from "@/lib/attendance/load";
import { requirePermission } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { confirmRoster } from "../actions";
import { SignNote } from "@/components/signature/Signed";

async function BusContent({ searchParams }: PageProps<"/[lang]/attendance/bus">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "bus.confirm");
  const params = await searchParams;
  const s = t.attendance;
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const ar = locale === "ar";
  const today = isoToday();
  const current = await currentSetup();
  const schoolDay = !!current && isTeachingDay(today, current.setup);
  const supabase = await createClient();
  const [progress, { data: absent }] = await Promise.all([schoolDay ? loadProgress(supabase, today) : [], supabase.rpc("bus_absentees")]);
  const rows = progress.filter((p) => p.bus_students > 0);
  const deadline = current ? Math.min(...current.setup.buildings.map((b) => eventFor(current.setup, "BUS_ROSTER", b.schedule) ?? Infinity)) : NaN;

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.busPageTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{fill(s.busPageIntro, { time: clock(deadline) })}</p>
        <SignNote className="mt-1" />
        <Flash ok={params.saved ? s.saved : null} error={error} />
        {!schoolDay ? (
          <LeafCard className="mt-5">{current ? s.noDay : s.noYear}</LeafCard>
        ) : (
          <ul className="mt-5 space-y-3">
            {rows.map((r) => {
              const missing = (absent ?? []).filter((a) => a.building_code === r.building_code);
              return (
                <li key={r.building_code} data-testid={`roster-${r.building_code}`}>
                  <LeafCard accent={!r.bus_completed_at}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          <bdi>{r.building_code}</bdi> · {fill(s.busStudents, { n: r.bus_students })}
                        </p>
                        <p className="text-sm text-nvs-grey" data-testid="roster-state">
                          {!r.bus_completed_at
                            ? s.busNotDone
                            : `${fill(s.busDoneAt, { time: stamp(r.bus_completed_at) })} ${r.bus_confirmed_at ? fill(s.busConfirmedAt, { time: stamp(r.bus_confirmed_at) }) : ""}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/${locale}/students/print/bus?building=${r.building_code}`} className={buttonLight}>
                          {t.students.printBus}
                        </Link>
                        {r.bus_completed_at && !r.bus_confirmed_at && (
                          <form action={confirmRoster}>
                            <input type="hidden" name="lang" value={locale} />
                            <input type="hidden" name="building" value={r.building_code} />
                            <button type="submit" className={button}>
                              {s.confirmRoster}
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                    {r.bus_completed_at && (
                      <div className="mt-3 text-sm" data-testid="bus-absent">
                        <p className="font-medium">{s.busAbsent}</p>
                        {missing.length === 0 ? (
                          <p>{s.busAbsentNone}</p>
                        ) : (
                          <ul>
                            {missing.map((a) => (
                              <li key={a.student_no}>
                                <bdi>{a.route_code}</bdi> · {ar ? a.name_ar : a.name_en} · <bdi>{a.class_code}</bdi>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </LeafCard>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </AppShell>
  );
}

export default function BusPage(props: PageProps<"/[lang]/attendance/bus">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <BusContent {...props} />
    </Suspense>
  );
}
