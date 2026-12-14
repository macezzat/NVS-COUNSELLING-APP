import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { STATE_CLASS } from "@/components/control/text";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { countByState } from "@/lib/control/engine";
import { currentSetup, isoToday, loadControlDay } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";

const STATES = ["done_on_time", "done_late", "due", "missed", "excused"] as const;

/** Every building today, for the Head of Office and the Principal. */
async function ControlContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "control.overview");
  const c = t.control;
  const current = await currentSetup();
  const today = isoToday();
  const days = current ? await loadControlDay(current.setup, today, current.setup.buildings.map((b) => b.code)) : [];

  // Who is on duty: the building supervisor, or the cover on an absence day.
  const supabase = await createClient();
  const { data: holders } = await supabase
    .from("role_assignments")
    .select("building_code, role_code, staff(name_en, name_ar), academic_years!inner(is_current)")
    .eq("academic_years.is_current", true)
    .in("role_code", ["BUILDING_SUPERVISOR", "COVER_1"])
    .lte("starts_on", today)
    .or(`ends_on.is.null,ends_on.gte.${today}`);
  const nameOf = (code: string, role: string) => {
    const h = (holders ?? []).find((x) => x.building_code === code && x.role_code === role);
    return h?.staff ? (locale === "ar" && h.staff.name_ar ? h.staff.name_ar : h.staff.name_en) : "";
  };

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{c.overviewTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{c.overviewIntro}</p>
        {!current ? (
          <LeafCard className="mt-6">{c.noYear}</LeafCard>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse bg-white text-sm" data-testid="overview">
              <thead>
                <tr className="border-b border-nvs-line text-start">
                  <th className="p-2 text-start">{c.building}</th>
                  <th className="p-2 text-start">{c.onDuty}</th>
                  {STATES.map((s) => (
                    <th key={s} className="p-2 text-center">
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${STATE_CLASS[s]}`}>{c.states[s]}</span>
                    </th>
                  ))}
                  <th className="p-2 text-center">{c.openAlerts}</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {days.map(({ building, items, absence }) => {
                  const counts = countByState(items);
                  const alerts = items.reduce((n, i) => n + i.alerts.length, 0);
                  const cover = nameOf(building.code, "COVER_1");
                  return (
                    <tr key={building.code} className="border-b border-nvs-line" data-testid={`row-${building.code}`}>
                      <td className="p-2 font-medium">{building.code}</td>
                      <td className="p-2">
                        {absence ? (cover ? `${c.cover}: ${cover}` : c.noCover) : nameOf(building.code, "BUILDING_SUPERVISOR")}
                      </td>
                      {STATES.map((s) => (
                        <td key={s} className="p-2 text-center" data-testid={`${building.code}-${s}`}>
                          {counts[s] ?? 0}
                        </td>
                      ))}
                      <td className={`p-2 text-center ${alerts ? "font-medium text-nvs-red" : ""}`}>{alerts}</td>
                      <td className="p-2">
                        <Link className="underline" href={`/${locale}/today?building=${building.code}`}>
                          {c.view}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {days.every((d) => !d.items.length) && <p className="mt-3 text-sm">{c.noDay}</p>}
          </div>
        )}
      </main>
    </AppShell>
  );
}

export default function ControlPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ControlContent />
    </Suspense>
  );
}
