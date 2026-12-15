import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input } from "@/components/attendance/text";
import { ContactItem, pick } from "@/components/followup/ContactItem";
import { contactFilter } from "@/components/followup/filter";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { followupBuildings, loadContacts, writesContacts } from "@/lib/followup/load";
import { CONTACT_REASONS } from "@/lib/followup/rules";
import { createClient } from "@/lib/supabase/server";

/** Parent Contact Log (04.5-FRM-02) of a building. */
async function ContactsContent({ searchParams }: PageProps<"/[lang]/contacts">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const f = t.followup;
  const error = typeof params.error === "string" ? pick(f.errors, params.error in f.errors ? params.error : "invalid") : null;
  const current = await currentSetup();
  const today = isoToday();
  const buildings = current ? followupBuildings(user, current.setup) : [];
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{f.contactsTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{f.contactsIntro}</p>
        <p className="mt-1 text-sm font-medium">{f.confidentialNote}</p>
        <Flash ok={params.saved === "cancelled" ? f.contactCancelled : params.saved ? f.saved : null} error={error} />
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{f.noYear}</LeafCard>);
  const x = contactFilter(params, buildings, current.setup, today);
  if (!x.building) return shell(<LeafCard className="mt-6"><p data-testid="not-allowed">{f.noBuilding}</p></LeafCard>);
  const contacts = await loadContacts(await createClient(), current.yearId, x.query);
  const writes = writesContacts(user, x.building.code);
  return shell(
    <>
      <div className="mt-4 flex flex-wrap gap-3">
        {writes && <Link href={`/${locale}/contacts/new`} className={button}>{f.newContact}</Link>}
        <Link href={`/${locale}/contacts/print?${x.address}`} className={buttonLight}>{f.print}</Link>
      </div>
      <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
        {buildings.length > 1 ? (
          <label className="flex flex-col text-sm">
            {f.building}
            <select name="building" defaultValue={x.building.code} className={input}>
              {buildings.map((b) => <option key={b.code} value={b.code}>{b.code}</option>)}
            </select>
          </label>
        ) : (
          <input type="hidden" name="building" value={x.building.code} />
        )}
        <label className="flex flex-col text-sm">{f.from}<input type="date" name="from" defaultValue={x.from} max={today} className={input} /></label>
        <label className="flex flex-col text-sm">{f.to}<input type="date" name="to" defaultValue={x.to} max={today} className={input} /></label>
        <label className="flex flex-col text-sm">
          {f.class}
          <select name="class" defaultValue={x.cls} className={input}>
            <option value="">{f.allClasses}</option>
            {x.classes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-sm">
          {f.reason}
          <select name="reason" defaultValue={x.reason} className={input}>
            <option value="">{f.allReasons}</option>
            {CONTACT_REASONS.map((r) => <option key={r} value={r}>{f.reasons[r]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" name="open" value="1" defaultChecked={x.openOnly} className="size-5" />{f.openOnly}</label>
        <button type="submit" className={buttonLight}>{f.show}</button>
      </form>
      {contacts.length === 0 ? (
        <p className="mt-5 text-sm" data-testid="no-contacts">{f.contactsNone}</p>
      ) : (
        <ul className="mt-5 space-y-3" data-testid="contacts">
          {contacts.map((c) => <ContactItem key={c.id} c={c} f={f} locale={locale} today={today} writes={writes} back={`contacts?${x.address}`} />)}
        </ul>
      )}
    </>,
  );
}

export default function ContactsPage(props: PageProps<"/[lang]/contacts">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ContactsContent {...props} />
    </Suspense>
  );
}
