import { Suspense, type ReactNode } from "react";
import { buttonLight, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { CaseLine } from "@/components/followup/CaseLine";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { eventFor } from "@/lib/attendance/load";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { MISSED_AT } from "@/lib/control/definitions";
import { classesOf, followupBuildings, loadCaseList } from "@/lib/followup/load";
import { missingContacts } from "@/lib/followup/rules";
import { createClient } from "@/lib/supabase/server";

/** Attendance follow-up cases (matrix task 24): open ones first, those with missing contacts on top. */
async function FollowUpContent({ searchParams }: PageProps<"/[lang]/followup">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const f = t.followup;
  const current = await currentSetup();
  const buildings = current ? followupBuildings(user, current.setup) : [];
  const chosen = buildings.find((b) => b.code === params.building);
  const report = current && buildings[0] ? eventFor(current.setup, "REPORT_DEADLINE", (chosen ?? buildings[0]).schedule) : null;
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{f.casesTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{fill(f.casesIntro, { time: report === null ? "" : clock(report + MISSED_AT.offset) })}</p>
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{f.noYear}</LeafCard>);
  if (!buildings.length) return shell(<LeafCard className="mt-6"><p data-testid="not-allowed">{f.noBuilding}</p></LeafCard>);
  const classes = (chosen ? [chosen] : buildings).flatMap((b) => classesOf(current.setup, b.code));
  const cases = await loadCaseList(await createClient(), current.yearId, { classes });
  const open = cases.filter((c) => c.status === "open").sort((a, b) => Number(!missingContacts(a).length) - Number(!missingContacts(b).length));
  const closed = cases.filter((c) => c.status === "closed");
  return shell(
    <>
      {buildings.length > 1 && (
        <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
          <label className="flex flex-col text-sm">
            {f.building}
            <select name="building" defaultValue={chosen?.code ?? ""} className={input}>
              <option value="">{t.nav.control}</option>
              {buildings.map((b) => <option key={b.code} value={b.code}>{b.code}</option>)}
            </select>
          </label>
          <button type="submit" className={buttonLight}>{f.show}</button>
        </form>
      )}
      <h2 className="mt-6 font-medium">{f.openCases} ({open.length})</h2>
      {open.length === 0 ? <p className="mt-2 text-sm">{f.casesNone}</p> : (
        <ul className="mt-3 space-y-2" data-testid="open-cases">{open.map((c) => <CaseLine key={c.id} c={c} f={f} locale={locale} />)}</ul>
      )}
      <details className="mt-6">
        <summary className="cursor-pointer font-medium">{f.closedCases} ({closed.length})</summary>
        {closed.length === 0 ? <p className="mt-2 text-sm">{f.closedNone}</p> : (
          <ul className="mt-3 space-y-2" data-testid="closed-cases">{closed.map((c) => <CaseLine key={c.id} c={c} f={f} locale={locale} />)}</ul>
        )}
      </details>
    </>,
  );
}

export default function FollowUpPage(props: PageProps<"/[lang]/followup">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <FollowUpContent {...props} />
    </Suspense>
  );
}
