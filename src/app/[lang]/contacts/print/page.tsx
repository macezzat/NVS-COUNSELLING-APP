import { Suspense } from "react";
import { contactFilter } from "@/components/followup/filter";
import { A, both, ContactTable, E, noBreak } from "@/components/followup/print";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { followupBuildings, loadContacts } from "@/lib/followup/load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

/** Parent Contact Log for the file (bilingual, A4), with the filters of the log page. */
async function PrintContactsContent({ searchParams }: PageProps<"/[lang]/contacts/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const current = await currentSetup();
  const x = current ? contactFilter(await searchParams, followupBuildings(user, current.setup), current.setup, isoToday()) : null;
  if (!current || !x?.building) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6"><LeafCard>{t.followup.noBuilding}</LeafCard></main>
      </AppShell>
    );
  }
  const supabase = await createClient();
  const contacts = (await loadContacts(supabase, current.yearId, x.query)).reverse();
  const signed = await loadSigned(supabase, "parent_contacts", contacts.map((c) => c.id));
  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end"><PrintButton label={t.control.print} /></div>
        <section className="print-page text-[8pt]" data-testid="print-contacts">
          <PrintHeader title={`${E.printLog}: ${x.building.code}`} titleAr={`${A.printLog}: ⁦${x.building.code}⁩`} />
          <p className="mb-2 font-medium">
            {x.openOnly
              ? both(E.openOnly, A.openOnly)
              : both(`${E.from} ${noBreak(x.from)} ${E.to.toLowerCase()} ${noBreak(x.to)}`, `${A.from} ${noBreak(x.from)} ${A.to} ${noBreak(x.to)}`)}
          </p>
          {contacts.length === 0 ? <p>{both(E.contactsNone, A.contactsNone)}</p> : <ContactTable contacts={contacts} showStudent />}
          <SignedFoot signed={lastPerPerson(signed)} />
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintContactsPage(props: PageProps<"/[lang]/contacts/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintContactsContent {...props} />
    </Suspense>
  );
}
