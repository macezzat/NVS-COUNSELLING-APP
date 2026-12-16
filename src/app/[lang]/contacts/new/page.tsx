import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { pick } from "@/components/followup/ContactItem";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { loadRoster } from "@/lib/attendance/load";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { classesOf, followupBuildings, loadGuardians, writesContacts } from "@/lib/followup/load";
import { CONTACT_CHANNELS, CONTACT_DIRECTIONS, CONTACT_OUTCOMES, CONTACT_REASONS } from "@/lib/followup/rules";
import { formatPhone } from "@/lib/students/phone";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { logContact } from "../actions";
import { SignNote } from "@/components/signature/Signed";

const MAX = 30;
const CASE = /^[0-9a-f-]{36}$/;

/** A new entry of the contact log: find the student, then the form. `?case=` returns to the case. */
async function NewContactContent({ searchParams }: PageProps<"/[lang]/contacts/new">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const f = t.followup;
  const ar = locale === "ar";
  const error = typeof params.error === "string" ? pick(f.errors, params.error in f.errors ? params.error : "invalid") : null;
  const current = await currentSetup();
  const buildings = current ? followupBuildings(user, current.setup).filter((b) => writesContacts(user, b.code)) : [];
  const fromCase = typeof params.case === "string" && CASE.test(params.case) ? params.case : null;
  const back = fromCase ? `followup/${fromCase}` : "contacts";
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <Link href={`/${locale}/${back}`} className="text-sm underline">{f.back}</Link>
        <h1 className="mt-2 text-2xl font-medium">{f.newContact}</h1>
        <p className="mt-1 text-sm font-medium">{f.confidentialNote}</p>
        <Flash error={error} />
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{f.noYear}</LeafCard>);
  if (!buildings.length) return shell(<LeafCard className="mt-6"><p data-testid="not-allowed">{f.noBuilding}</p></LeafCard>);

  const supabase = await createClient();
  const classes = buildings.flatMap((b) => classesOf(current.setup, b.code));
  const roster = await loadRoster(supabase, current.yearId, classes, isoToday());
  const name = (s: { nameEn: string; nameAr: string }) => (ar ? s.nameAr : s.nameEn);
  const chosen = typeof params.student === "string" ? roster.find((s) => s.id === params.student) : undefined;
  if (chosen) {
    const guardians = (await loadGuardians(supabase, [chosen.id])).get(chosen.id) ?? [];
    const reason = CONTACT_REASONS.find((r) => r === params.reason) ?? "";
    const select = (label: string, field: string, values: readonly string[], map: object, value: string) => (
      <label className="flex flex-col gap-1 text-sm">
        {label}
        <select name={field} required defaultValue={value} className={input}>
          {!value && <option value="" disabled />}
          {values.map((v) => <option key={v} value={v}>{pick(map, v)}</option>)}
        </select>
      </label>
    );
    return shell(
      <LeafCard className="mt-5">
        <p className="font-medium" data-testid="chosen">{name(chosen)} · <bdi>{chosen.classCode}</bdi> · <bdi>{chosen.no}</bdi></p>
        <ul className="mt-2 flex flex-wrap gap-3 text-sm">
          {guardians.map((g) => (
            <li key={g.id}>{g.name}: <a href={`tel:${g.phone}`} dir="ltr" className="underline">{formatPhone(g.phone)}</a></li>
          ))}
        </ul>
        <form action={logContact} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="lang" value={locale} />
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="errorBack" value={`contacts/new?student=${chosen.id}${fromCase ? `&case=${fromCase}` : ""}${reason ? `&reason=${reason}` : ""}`} />
          <input type="hidden" name="student" value={chosen.id} />
          {select(f.direction, "direction", CONTACT_DIRECTIONS, f.directions, "outgoing")}
          <label className="flex flex-col gap-1 text-sm">{f.time}<input type="time" name="at" required defaultValue={clock(schoolMinutes())} className={input} /></label>
          <label className="flex flex-col gap-1 text-sm">
            {f.guardian}
            <select name="guardian" required defaultValue="" className={input}>
              <option value="" disabled />
              {guardians.map((g) => <option key={g.id} value={g.id}>{g.name} ({pick(t.students.relations, g.relation)})</option>)}
              <option value="OTHER">{f.otherPerson}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">{f.otherName}<input type="text" name="person" maxLength={120} className={input} /></label>
          {select(f.channel, "channel", CONTACT_CHANNELS, f.channels, "phone")}
          {select(f.reason, "reason", CONTACT_REASONS, f.reasons, reason)}
          {select(f.outcome, "outcome", CONTACT_OUTCOMES, f.outcomes, "reached")}
          {select(f.counsellorInformed, "counsellorInformed", ["not_needed", "yes", "no"], f.informed, "not_needed")}
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">{f.summary}<textarea name="summary" rows={3} maxLength={1000} className={input} /></label>
          <label className="flex flex-col gap-1 text-sm">{f.actionTaken}<input type="text" name="actionTaken" maxLength={500} className={input} /></label>
          <label className="flex flex-col gap-1 text-sm">{f.followupOn}<input type="date" name="followupOn" min={isoToday()} className={input} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="actionNeeded" className="size-5" />{f.actionNeeded}</label>
          <div className="sm:text-end"><button type="submit" className={button}>{f.save}</button></div>
          <SignNote className="sm:col-span-2" />
        </form>
      </LeafCard>,
    );
  }
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const cls = classes.find((c) => c === params.class) ?? "";
  const found = q || cls ? roster.filter((s) => (!cls || s.classCode === cls) && (!q || `${s.no} ${s.nameEn} ${s.nameAr}`.toLowerCase().includes(q))) : [];
  return shell(
    <LeafCard className="mt-5">
      <h2 className="font-medium">{f.search}</h2>
      <form method="get" className="mt-3 flex flex-wrap items-end gap-3">
        <input type="search" name="q" defaultValue={q} aria-label={f.searchPlaceholder} placeholder={f.searchPlaceholder} className={`${input} min-w-0 flex-1`} />
        <label className="flex flex-col text-sm">
          {f.class}
          <select name="class" defaultValue={cls} className={input}>
            <option value="">{f.allClasses}</option>
            {classes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <button type="submit" className={button}>{f.find}</button>
      </form>
      {(q || cls) && found.length === 0 && <p className="mt-3 text-sm">{f.none}</p>}
      <ul className="mt-3 divide-y divide-nvs-line" data-testid="results">
        {found.slice(0, MAX).map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{name(s)} · <bdi>{s.classCode}</bdi> · <bdi className="text-sm text-nvs-grey">{s.no}</bdi></span>
            <Link href={`/${locale}/contacts/new?student=${s.id}`} className={buttonLight}>{f.choose}</Link>
          </li>
        ))}
      </ul>
      {found.length > MAX && <p className="mt-2 text-sm text-nvs-grey">{fill(f.more, { n: MAX })}</p>}
    </LeafCard>,
  );
}

export default function NewContactPage(props: PageProps<"/[lang]/contacts/new">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewContactContent {...props} />
    </Suspense>
  );
}
