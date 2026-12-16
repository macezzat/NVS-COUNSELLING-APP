import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { levelTitle, personName, stateText } from "@/components/duty/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { warningState, weekEnd } from "@/lib/lessons/follow-up";
import { dutyAccess, loadWarnings, missLimit } from "@/lib/lessons/follow-up-load";
import { loadReceipts } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";

/** Warnings about lessons not recorded: a teacher's own, or those the person issues or oversees. */
async function WarningsContent({ searchParams }: PageProps<"/[lang]/warnings">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [d, ar] = [t.duty, locale === "ar"];
  const current = await currentSetup();
  if (!current || !dutyAccess(user).warnings) return <NoAccess user={user} text={current ? d.noAccess : t.lessons.noYear} />;
  const params = await searchParams;
  const errors = d.errors as Record<string, string>;
  const limit = missLimit(current.setup);
  // What this person has to do comes first.
  const turn = (w: Awaited<ReturnType<typeof loadWarnings>>[number]) => {
    const state = warningState(w);
    return (state === "waiting_reply" && w.mine) || (state === "waiting_issuer" && w.acts) || (state === "waiting_hr" && w.acts_hr);
  };
  const supabase = await createClient();
  const rows = (await loadWarnings(supabase)).sort((a, b) => Number(turn(b)) - Number(turn(a)));
  const receipts = await loadReceipts(supabase, rows.map((w) => w.id));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{d.warningsTitle}</h1>
        {limit !== null && <p className="mt-1 text-sm text-nvs-grey">{fill(d.warningsIntro, { n: limit })}</p>}
        <Flash error={typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null} />
        {!rows.length ? (
          <LeafCard className="mt-5">
            <p data-testid="no-warnings">{d.noWarnings}</p>
          </LeafCard>
        ) : (
          <ul className="mt-5 space-y-3" data-testid="warnings">
            {rows.map((w) => (
              <li key={w.id} data-testid="warning">
                <LeafCard accent={turn(w)}>
                  <p className="text-xs font-medium uppercase tracking-[0.2em] text-nvs-red">
                    {fill(d.level, { n: w.level })} · {levelTitle(d, w.level)}
                  </p>
                  <p className="mt-1 font-medium">
                    <Link className="underline" href={`/${locale}/warnings/${w.id}`}>
                      {personName(ar, w.staff_en, w.staff_ar)}
                    </Link>
                  </p>
                  <p className="mt-1 text-sm text-nvs-grey">
                    {ar && w.department_ar ? w.department_ar : w.department_en} · {fill(d.week, { from: w.week_start, to: weekEnd(w.week_start) })} · {fill(d.lessonsN, { n: w.lessons })}
                  </p>
                  <p className="mt-1 text-sm" data-testid="warning-state">
                    {stateText(d, w)}
                    {!w.cancelled_at && !receipts.has(w.id) && <span className="text-nvs-red"> · {t.signature.receiptNone}</span>}
                  </p>
                </LeafCard>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}

export default function WarningsPage(props: PageProps<"/[lang]/warnings">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <WarningsContent {...props} />
    </Suspense>
  );
}
