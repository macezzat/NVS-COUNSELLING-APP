import { Suspense } from "react";
import { stamp, stampDate } from "@/components/attendance/text";
import { caseTitle } from "@/components/followup/CaseLine";
import { pick } from "@/components/followup/ContactItem";
import { A, both, cell, ContactTable, E, noBreak } from "@/components/followup/print";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadCase } from "@/lib/followup/load";
import { countedDays, followUpCounts, limitsFrom, missingContacts } from "@/lib/followup/rules";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

/** Follow-up case sheet for the file (bilingual, A4). */
async function PrintCaseContent({ params }: PageProps<"/[lang]/followup/[id]/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const { id } = await params;
  const current = await currentSetup();
  const supabase = await createClient();
  const data = current && /^[0-9a-f-]{36}$/.test(id) ? await loadCase(supabase, current.yearId, id) : null;
  if (!current || !data) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6"><LeafCard>{t.followup.caseNotFound}</LeafCard></main>
      </AppShell>
    );
  }
  const { case: c, marks, contacts, actions } = data;
  const signed = (
    await Promise.all([
      loadSigned(supabase, "followup_cases", [c.id]),
      loadSigned(supabase, "followup_actions", actions.map((x) => x.id)),
      loadSigned(supabase, "parent_contacts", contacts.map((x) => x.id)),
    ])
  ).flat();
  const limits = limitsFrom(current.setup.targets);
  const n = followUpCounts(marks, limits, current.setup.year.t2Start);
  const missing = c.status === "open" ? missingContacts(c) : [];
  const rows: [string, string, React.ReactNode][] = [
    [E.student, A.student, <>{c.student.nameEn}<span className="ar block" dir="rtl">{c.student.nameAr}</span>{c.student.no}, {c.student.classCode}</>],
    [E.printCase, A.printCase, both(caseTitle(E, c), caseTitle(A, c))],
    [E.openedAt, A.openedAt, `${noBreak(stampDate(c.opened_at))} ${stamp(c.opened_at)}`],
    [
      E.countedDays, A.countedDays,
      <ul key="days">{countedDays(c, marks, limits, current.setup.year.t2Start).map((d) => <li key={`${d.date}${d.status}`}>{noBreak(d.date)}: {pick(en.attendance.statuses, d.status)} / <bdi className="ar">{pick(ar.attendance.statuses, d.status)}</bdi></li>)}</ul>,
    ],
    [E.countsTitle, A.countsTitle, <ul key="counts">{(["unexcused", "absent", "lateDays", "excused", "late"] as const).map((k) => <li key={k}>{E.counts[k]} / <bdi className="ar">{A.counts[k]}</bdi>: {n[k]}</li>)}</ul>],
    [pick(E.caseStates, c.status), pick(A.caseStates, c.status), missing.length ? <>{missing.map((m) => <div key={m}>{both(E.missing[m], A.missing[m])}</div>)}</> : c.outcome ? <bdi>{c.outcome}</bdi> : both(E.contactsDone, A.contactsDone)],
  ];
  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end"><PrintButton label={t.control.print} /></div>
        <section className="print-page text-[9pt]" data-testid="print-case">
          <PrintHeader title={E.printCase} titleAr={A.printCase} />
          <table className="w-full border-collapse">
            <tbody>
              {rows.map(([e, a, value]) => (
                <tr key={e}>
                  <th className={`${cell} w-48 bg-gray-100 text-start`}>{both(e, a)}</th>
                  <td className={cell}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="mb-1 mt-4 font-medium">{both(E.contactHistory, A.contactHistory)}</h2>
          {contacts.length === 0 ? <p>{both(E.contactsNone, A.contactsNone)}</p> : <ContactTable contacts={[...contacts].reverse()} showStudent={false} />}
          <h2 className="mb-1 mt-4 break-inside-avoid break-after-avoid font-medium">{both(E.actionsTitle, A.actionsTitle)}</h2>
          {actions.length === 0 ? <p>{both(E.actionsNone, A.actionsNone)}</p> : (
            <table className="w-full border-collapse">
              <tbody>
                {actions.map((x) => (
                  <tr key={x.id}>
                    <td className={`${cell} w-24`}>{noBreak(stampDate(x.added_at))}</td>
                    <td className={cell}>{both(pick(E.actions, x.kind), pick(A.actions, x.kind))}</td>
                    <td className={cell}><bdi>{x.note}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <SignedFoot signed={lastPerPerson(signed)} />
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintCasePage(props: PageProps<"/[lang]/followup/[id]/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintCaseContent {...props} />
    </Suspense>
  );
}
