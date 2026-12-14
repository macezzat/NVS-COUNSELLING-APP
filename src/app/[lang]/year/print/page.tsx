import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { printText } from "@/components/setup/year-text";
import {
  BellsTable,
  BuildingsTable,
  CalendarTable,
  ClassesTable,
  KeyDatesTable,
  RoutineTable,
  TargetsTable,
} from "@/components/setup/YearTables";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { pickYear } from "@/lib/setup/current-year";
import { loadYearSetup } from "@/lib/setup/load";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";

const both = (name: string, nameAr: string) => (
  <>
    {name}
    {nameAr && <span className="ar block">{nameAr}</span>}
  </>
);
const text = printText(both);
const h2 = "mb-2 mt-4 font-medium";


/** The imported year on A4, bilingual, one sheet per part, each with the official letterhead. */
async function YearPrintContent({ searchParams }: PageProps<"/[lang]/year/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const supabase = await createClient();
  const year = await pickYear(supabase, params.year);
  const setup = year ? await loadYearSetup(supabase, year, schoolToday().toISOString().slice(0, 10)) : null;
  if (!year || !setup) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-5xl p-6">
          <LeafCard>{t.year.noYear}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const sheet = (key: keyof typeof en.year.tabs, body: React.ReactNode) => (
    <section className="print-page" data-testid={`print-${key}`}>
      <PrintHeader title={`${en.year.title} ${year.name}: ${en.year.tabs[key]}`} titleAr={`${ar.year.title} \u2066${year.name}\u2069: ${ar.year.tabs[key]}`} />
      {body}
    </section>
  );

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.year.print} />
        </div>
        {sheet(
          "dates",
          <>
            <h2 className={h2}>{`${en.year.keyDates} / ${ar.year.keyDates}`}</h2>
            <KeyDatesTable setup={setup} t={text} />
            <h2 className={h2}>{`${en.year.calendar} / ${ar.year.calendar}`}</h2>
            <CalendarTable setup={setup} t={text} />
          </>,
        )}
        {sheet("bells", <BellsTable setup={setup} t={text} />)}
        {sheet(
          "buildings",
          <>
            <BuildingsTable setup={setup} t={text} />
            <h2 className={h2}>{`${en.year.classes} / ${ar.year.classes}`}</h2>
            <ClassesTable setup={setup} t={text} />
          </>,
        )}
        {sheet("targets", <TargetsTable setup={setup} t={text} />)}
        {sheet("routine", <RoutineTable setup={setup} t={text} />)}
      </main>
    </AppShell>
  );
}

export default function YearPrintPage(props: PageProps<"/[lang]/year/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <YearPrintContent {...props} />
    </Suspense>
  );
}
