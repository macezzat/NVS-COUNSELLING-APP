import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName, type DutyStrings } from "@/components/duty/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { deductionState, totalMarks } from "@/lib/lessons/follow-up";
import { dutyAccess, loadDeductions, type DeductionRow } from "@/lib/lessons/follow-up-load";
import { targetNumber } from "@/lib/lessons/rules";
import { createClient } from "@/lib/supabase/server";
import { decideDeductions } from "../../warnings/actions";
import { SignNote } from "@/components/signature/Signed";

/** The person's own decision on a row; null when the row is not theirs to decide. */
function mine(r: DeductionRow) {
  if (r.as_head) return { own: r.head_ok, other: r.senior_ok };
  if (r.as_senior) return { own: r.senior_ok, other: r.head_ok };
  return null;
}

function Item({ r, d, locale, tick }: { r: DeductionRow; d: DutyStrings; locale: Locale; tick: boolean }) {
  const ar = locale === "ar";
  const state = deductionState(r);
  const decision = (label: string, ok: boolean | null, name: string, at: string | null) => (
    <span className="block">
      {label}: {ok === null ? d.notYet : `${ok ? d.yes : d.no}${ar ? "،" : ","} ${name}`} {at && <bdi className="whitespace-nowrap">{stampDate(at)}</bdi>}
    </span>
  );
  return (
    <li className="rounded-leaf border border-nvs-line bg-white p-4 text-sm" data-testid={`deduction-${r.student_no}-${r.number}`}>
      <label className={`flex items-start gap-3 ${tick ? "cursor-pointer" : ""}`}>
        {tick && <input type="checkbox" name="deduction" value={r.id} aria-label={d.tick} className="mt-1 size-5" />}
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium">
            {ar ? r.name_ar : r.name_en} <bdi className="text-sm font-normal text-nvs-grey">{r.class_code}</bdi>
          </span>
          <span className="block">
            {ar && r.subject_ar ? r.subject_ar : r.subject_en} · {fill(d.term, { n: r.term })} · <bdi dir="ltr" className="font-medium">
              -{r.marks}
            </bdi>
          </span>
          <span className="block text-nvs-grey">{fill(d.lateNumber, { n: r.number, date: r.late_on ?? "", minutes: r.minutes ?? "" })}</span>
          <span className="mt-1 block" data-testid="decisions">
            {decision(d.head, r.head_ok, personName(ar, r.head_en, r.head_ar), r.head_at)}
            {decision(d.senior, r.senior_ok, personName(ar, r.senior_en, r.senior_ar), r.senior_at)}
          </span>
          {r.reject_reason && <span className="block">{r.reject_reason}</span>}
        </span>
        <span
          data-testid="deduction-state"
          className={`rounded-full px-3 py-1 text-xs font-medium ${state === "approved" ? "bg-nvs-blue text-white" : state === "rejected" ? "bg-gray-200 text-gray-700" : "border border-nvs-blue"}`}
        >
          {d.deductionStates[state]}
        </span>
      </label>
    </li>
  );
}

function DecideForm({ rows, d, locale, testid }: { rows: DeductionRow[]; d: DutyStrings; locale: Locale; testid: string }) {
  return (
    <form action={decideDeductions} className="mt-3" data-testid={testid}>
      <input type="hidden" name="lang" value={locale} />
      <ul className="space-y-3">
        {rows.map((r) => (
          <Item key={r.id} r={r} d={d} locale={locale} tick />
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm">
          {d.rejectReason}
          <input name="reason" maxLength={300} className={input} />
        </label>
        <button type="submit" name="decision" value="approve" className={button}>
          {d.approve}
        </button>
        <button type="submit" name="decision" value="reject" className={buttonLight}>
          {d.reject}
        </button>
      </div>
      <SignNote className="mt-2" />
    </form>
  );
}

/** Lateness marks proposed by the app: the head of department and the vice principal decide each one. */
async function MarksContent({ searchParams }: PageProps<"/[lang]/lessons/marks">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const d = t.duty;
  const current = await currentSetup();
  if (!current || !dutyAccess(user).marks) return <NoAccess user={user} text={current ? d.noAccess : t.lessons.noYear} />;
  const params = await searchParams;
  const errors = d.errors as Record<string, string>;
  const rows = await loadDeductions(await createClient());
  const from = targetNumber(current.setup.targets, "LESSON_LATE");
  const marks = targetNumber(current.setup.targets, "LESSON_LATE_MARK");
  const waiting = rows.filter((r) => mine(r)?.own === null && mine(r)?.other !== false);
  const changeable = rows.filter((r) => typeof mine(r)?.own === "boolean" && mine(r)?.other === null);
  const rest = rows.filter((r) => !waiting.includes(r) && !changeable.includes(r));
  const decides = rows.some((r) => mine(r));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{d.marksTitle}</h1>
        {from !== null && marks !== null && <p className="mt-1 text-sm text-nvs-grey">{fill(d.marksIntro, { from, marks })}</p>}
        <Flash ok={params.saved ? d.decided : null} error={typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null} />
        <p className="mt-4 text-sm">
          <span data-testid="total-approved">{fill(d.totalApproved, { n: totalMarks(rows) })}</span> ·{" "}
          <Link className="underline" href={`/${locale}/lessons/marks/print`}>
            {d.printMarks}
          </Link>
        </p>
        {!rows.length && (
          <LeafCard className="mt-5">
            <p data-testid="no-deductions">{d.marksNone}</p>
          </LeafCard>
        )}
        {decides && (
          <section className="mt-6">
            <h2 className="text-lg font-medium">{d.toDecide}</h2>
            {waiting.length ? <DecideForm rows={waiting} d={d} locale={locale} testid="to-decide" /> : <p className="mt-2 text-sm text-nvs-grey">{d.toDecideNone}</p>}
          </section>
        )}
        {changeable.length > 0 && (
          <details className="mt-6" open={!!params.saved} data-testid="changeable">
            <summary className="cursor-pointer font-medium">
              {d.canChange}: {changeable.length}
            </summary>
            <DecideForm rows={changeable} d={d} locale={locale} testid="change" />
          </details>
        )}
        {rest.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-medium">{d.allDeductions}</h2>
            <ul className="mt-3 space-y-3" data-testid="all-deductions">
              {rest.map((r) => (
                <Item key={r.id} r={r} d={d} locale={locale} tick={false} />
              ))}
            </ul>
          </section>
        )}
      </main>
    </AppShell>
  );
}

export default function MarksPage(props: PageProps<"/[lang]/lessons/marks">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <MarksContent {...props} />
    </Suspense>
  );
}
