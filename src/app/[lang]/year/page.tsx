import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { screenText } from "@/components/setup/year-text";
import {
  BellsTable,
  BuildingsTable,
  CalendarTable,
  ClassesTable,
  KeyDatesTable,
  RoutineTable,
  TargetsTable,
} from "@/components/setup/YearTables";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { pickYear } from "@/lib/setup/current-year";
import { loadYearSetup } from "@/lib/setup/load";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";

const TABS = ["dates", "bells", "buildings", "targets", "routine"] as const;
type Tab = (typeof TABS)[number];

async function YearContent({ searchParams }: PageProps<"/[lang]/year">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const tab: Tab = TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "dates";
  const supabase = await createClient();
  const year = await pickYear(supabase, params.year);
  const setup = year ? await loadYearSetup(supabase, year, schoolToday().toISOString().slice(0, 10)) : null;
  const text = screenText(locale);
  const query = (k: Tab) => `/${locale}/year?${new URLSearchParams({ ...(year && params.year ? { year: year.id } : {}), tab: k })}`;
  const h2 = "mb-3 mt-6 text-lg font-medium";

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-6xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">
              {t.year.title}
              {year && (
                <bdi className="ms-2 text-nvs-grey" dir="ltr" data-testid="year-name">
                  {year.name}
                </bdi>
              )}
            </h1>
            <p className="mt-1 text-nvs-grey">{t.year.intro}</p>
          </div>
          {year && (
            <Link href={`/${locale}/year/print?year=${year.id}`} className="rounded-full bg-nvs-blue px-5 py-2 text-white">
              {t.year.print}
            </Link>
          )}
        </div>

        {!setup ? (
          <LeafCard className="mt-6">{t.year.noYear}</LeafCard>
        ) : (
          <>
            <nav aria-label={t.year.title} className="mt-6 flex flex-wrap gap-2">
              {TABS.map((k) => (
                <Link
                  key={k}
                  href={query(k)}
                  aria-current={k === tab ? "page" : undefined}
                  className={`rounded-full border px-4 py-1.5 text-sm ${
                    k === tab ? "border-nvs-blue bg-nvs-blue text-white" : "border-nvs-line bg-white text-nvs-blue"
                  }`}
                >
                  {t.year.tabs[k]}
                </Link>
              ))}
            </nav>
            <section className="mt-2" data-testid={`tab-${tab}`}>
              {tab === "dates" && (
                <>
                  <h2 className={h2}>{t.year.keyDates}</h2>
                  <KeyDatesTable setup={setup} t={text} />
                  <h2 className={h2}>{t.year.calendar}</h2>
                  <CalendarTable setup={setup} t={text} />
                </>
              )}
              {tab === "bells" && (
                <>
                  <h2 className={h2}>{t.year.tabs.bells}</h2>
                  <BellsTable setup={setup} t={text} />
                </>
              )}
              {tab === "buildings" && (
                <>
                  <h2 className={h2}>{t.year.tabs.buildings}</h2>
                  <BuildingsTable setup={setup} t={text} />
                  <h2 className={h2}>{t.year.classes}</h2>
                  <ClassesTable setup={setup} t={text} />
                </>
              )}
              {tab === "targets" && (
                <>
                  <h2 className={h2}>{t.year.tabs.targets}</h2>
                  <TargetsTable setup={setup} t={text} />
                </>
              )}
              {tab === "routine" && (
                <>
                  <h2 className={h2}>{t.year.tabs.routine}</h2>
                  <RoutineTable setup={setup} t={text} />
                </>
              )}
            </section>
          </>
        )}
      </main>
    </AppShell>
  );
}

export default function YearPage(props: PageProps<"/[lang]/year">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <YearContent {...props} />
    </Suspense>
  );
}
