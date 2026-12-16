import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { caseTitle } from "@/components/followup/CaseLine";
import { ContactItem, pick } from "@/components/followup/ContactItem";
import { Counts } from "@/components/followup/StudentFollowUp";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadCase } from "@/lib/followup/load";
import { CASE_ACTIONS, countedDays, limitsFrom, missingContacts } from "@/lib/followup/rules";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";
import { addCaseAction, closeCase } from "../../contacts/actions";
import { SignedLines, SignNote } from "@/components/signature/Signed";

const ID = /^[0-9a-f-]{36}$/;

/** One follow-up case: what was counted, who contacted the parent, actions and closing. */
async function CaseContent({ params, searchParams }: PageProps<"/[lang]/followup/[id]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const f = t.followup;
  const current = await currentSetup();
  // The access rules return the case only to people of the student's building.
  const supabase = await createClient();
  const data = current && ID.test(id) ? await loadCase(supabase, current.yearId, id) : null;
  const back = <Link href={`/${locale}/followup`} className="text-sm underline">{f.viewCases}</Link>;
  if (!current || !data) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl space-y-4 p-6">
          <LeafCard><p data-testid="not-found">{f.caseNotFound}</p></LeafCard>
          {back}
        </main>
      </AppShell>
    );
  }
  const { case: c, marks, contacts, actions } = data;
  const signed = (await Promise.all([loadSigned(supabase, "followup_cases", [c.id]), loadSigned(supabase, "followup_actions", actions.map((x) => x.id)), loadSigned(supabase, "parent_contacts", contacts.map((x) => x.id))])).flat();
  const building = current.setup.classes.find((x) => x.code === c.student.classCode)?.buildingCode ?? "";
  const writes = can(user, "followup.write", { buildingCode: building });
  const open = c.status === "open";
  const missing = open ? missingContacts(c) : [];
  const limits = limitsFrom(current.setup.targets);
  const days = countedDays(c, marks, limits, current.setup.year.t2Start);
  const steps = c.kind === "long" ? { title: f.stepsLong, list: f.longSteps } : c.kind === "late" ? { title: f.stepsLate, list: f.lateSteps } : null;
  const error = typeof query.error === "string" ? pick(f.errors, query.error in f.errors ? query.error : "invalid") : null;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="back" value={`followup/${c.id}`} />
      <input type="hidden" name="case" value={c.id} />
    </>
  );
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {back}
            <h1 className="mt-2 text-2xl font-medium" data-testid="case-title">{caseTitle(f, c)}</h1>
            <p>
              <Link href={`/${locale}/students/${c.student.no}`} className="underline">{locale === "ar" ? c.student.nameAr : c.student.nameEn}</Link> · <bdi>{c.student.classCode}</bdi> · <bdi>{c.student.no}</bdi>
            </p>
          </div>
          <Link href={`/${locale}/followup/${c.id}/print`} className={buttonLight}>{f.print}</Link>
        </div>
        <Flash ok={query.saved === "closed" ? f.caseClosed : query.saved === "cancelled" ? f.contactCancelled : query.saved ? f.saved : null} error={error} />

        <LeafCard accent={missing.length > 0}>
          <p className="font-medium" data-testid="case-state">{pick(f.caseStates, c.status)}</p>
          <p className="text-sm text-nvs-grey">
            {fill(f.reachedOn, { date: c.reached_on })} · {f.openedAt}: <bdi>{stampDate(c.opened_at)} {stamp(c.opened_at)}</bdi>
            {c.closed_at && ` · ${fill(f.closedOn, { date: stampDate(c.closed_at) })}`}
          </p>
          {missing.map((m) => <p key={m} className="mt-1 text-sm text-nvs-red" data-testid="missing">{f.missing[m]}</p>)}
          {open && !missing.length && <p className="mt-1 text-sm" data-testid="contacts-done">{f.contactsDone}</p>}
          {open && !c.holds && <p className="mt-2 text-sm font-medium" data-testid="not-holds">{f.notHolds}</p>}
          {c.status === "withdrawn" && <p className="mt-2 text-sm">{f.withdrawnNote}</p>}
          {c.outcome && <p className="mt-2 text-sm">{f.caseOutcome}: <bdi>{c.outcome}</bdi></p>}
        </LeafCard>

        <LeafCard>
          <h2 className="font-medium">{f.countedDays}</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm" data-testid="counted-days">
            {days.map((d) => (
              <li key={`${d.date}${d.status}`} className="rounded-full border border-nvs-line px-3 py-1">
                <bdi>{d.date}</bdi> {pick(t.attendance.statuses, d.status)}
              </li>
            ))}
          </ul>
          {c.kind === "absence" && limits.lateDay && days.some((d) => d.status === "late") && <p className="mt-2 text-sm text-nvs-grey">{fill(f.latenessDay, { n: limits.lateDay })}</p>}
          <h2 className="mt-5 font-medium">{f.countsTitle}</h2>
          <Counts marks={marks} setup={current.setup} f={f} />
        </LeafCard>

        {steps && (
          <LeafCard>
            <h2 className="font-medium">{steps.title}</h2>
            <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm" data-testid="policy-steps">{steps.list.map((s) => <li key={s}>{s}</li>)}</ol>
            {c.kind === "long" && <p className="mt-3 text-sm font-medium">{f.longNote}</p>}
          </LeafCard>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">{f.contactHistory}</h2>
            {writes && open && (
              <Link href={`/${locale}/contacts/new?student=${c.student_id}&case=${c.id}&reason=${c.kind === "late" ? "lateness" : "absence"}`} className={button}>{f.addContact}</Link>
            )}
          </div>
          <p className="mt-1 text-sm text-nvs-grey">{f.caseContactNote}</p>
          <ul className="mt-3 space-y-2">
            {contacts.map((x) => <ContactItem key={x.id} c={x} f={f} locale={locale} today={isoToday()} writes={writes} back={`followup/${c.id}`} showStudent={false} />)}
          </ul>
        </section>

        <LeafCard>
          <h2 className="font-medium">{f.actionsTitle}</h2>
          {actions.length === 0 ? <p className="mt-2 text-sm">{f.actionsNone}</p> : (
            <ul className="mt-2 space-y-1 text-sm" data-testid="actions">
              {actions.map((a) => <li key={a.id}><bdi>{stampDate(a.added_at)}</bdi> {pick(f.actions, a.kind)}{a.note && <>: <bdi>{a.note}</bdi></>}</li>)}
            </ul>
          )}
          {writes && open && (
            <form action={addCaseAction} className="mt-4 flex flex-wrap items-end gap-3">
              {hidden}
              <label className="flex flex-col gap-1 text-sm">
                {f.action}
                <select name="kind" required defaultValue="" className={input}>
                  <option value="" disabled />
                  {CASE_ACTIONS.map((k) => <option key={k} value={k}>{f.actions[k]}</option>)}
                </select>
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">{f.note}<input type="text" name="note" maxLength={500} className={input} /></label>
              <button type="submit" className={buttonLight}>{f.add}</button>
              <SignNote className="w-full" />
            </form>
          )}
        </LeafCard>

        {signed.length > 0 && (
          <LeafCard>
            <h2 className="mb-3 font-medium">{t.signature.signedHead}</h2>
            <SignedLines items={lastPerPerson(signed).map((x) => ({ signed: x }))} />
          </LeafCard>
        )}

        {writes && open && (
          <LeafCard>
            <h2 className="font-medium">{f.closeCase}</h2>
            {missing.length > 0 && c.holds ? <p className="mt-2 text-sm" data-testid="close-needs">{f.closeNeeds}</p> : (
              <form action={closeCase} className="mt-3 flex flex-wrap items-end gap-3">
                {hidden}
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">{f.caseOutcome}<input type="text" name="outcome" required maxLength={500} className={input} /></label>
                <button type="submit" className={button}>{f.closeCase}</button>
                <SignNote className="w-full" />
              </form>
            )}
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function CasePage(props: PageProps<"/[lang]/followup/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CaseContent {...props} />
    </Suspense>
  );
}
