import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { pick } from "@/components/followup/ContactItem";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { eventFor } from "@/lib/attendance/load";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { followupBuildings, loadCallList, writesContacts } from "@/lib/followup/load";
import { CONTACT_OUTCOMES } from "@/lib/followup/rules";
import { formatPhone } from "@/lib/students/phone";
import { createClient } from "@/lib/supabase/server";
import { logContact } from "../contacts/actions";
import { SignNote } from "@/components/signature/Signed";

const STATE = { known: "bg-nvs-blue text-white", tried: "bg-amber-100 text-amber-900", open: "bg-nvs-red text-white" };

/** Parents of today's absent students, to call by CALLS_DEADLINE (matrix task 23). */
async function CallsContent({ searchParams }: PageProps<"/[lang]/calls">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const f = t.followup;
  const ar = locale === "ar";
  const error = typeof params.error === "string" ? pick(f.errors, params.error in f.errors ? params.error : "invalid") : null;
  const current = await currentSetup();
  const buildings = current ? followupBuildings(user, current.setup) : [];
  const building = buildings.find((b) => b.code === params.building) ?? buildings[0];
  const today = isoToday();
  const date = dateParam(params.date, today);
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{f.callsTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{f.callsIntro}</p>
        <Flash ok={params.saved ? f.saved : null} error={error} />
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{f.noYear}</LeafCard>);
  if (!building) return shell(<LeafCard className="mt-6"><p data-testid="not-allowed">{f.noBuilding}</p></LeafCard>);
  const filter = (
    <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
      {buildings.length > 1 ? (
        <label className="flex flex-col text-sm">
          {f.building}
          <select name="building" defaultValue={building.code} className={input}>
            {buildings.map((b) => <option key={b.code} value={b.code}>{b.code}</option>)}
          </select>
        </label>
      ) : (
        <input type="hidden" name="building" value={building.code} />
      )}
      <label className="flex flex-col text-sm">
        {f.date}
        <input type="date" name="date" defaultValue={date} max={today} className={input} />
      </label>
      <button type="submit" className={buttonLight}>{f.show}</button>
    </form>
  );
  if (date > today || !isTeachingDay(date, current.setup)) return shell(<>{filter}<LeafCard className="mt-4">{f.callsNoDay}</LeafCard></>);

  const list = await loadCallList(await createClient(), current.yearId, current.setup, building.code, date);
  const called = list.lines.filter((l) => l.state !== "open").length;
  const due = eventFor(current.setup, "CALLS_DEADLINE", building.schedule);
  const writes = date === today && writesContacts(user, building.code);
  const relations = t.students.relations;
  const name = (s: { nameEn: string; nameAr: string }) => (ar ? s.nameAr : s.nameEn);
  // Still to call first, in class order.
  const lines = [...list.lines].sort((a, b) => Number(a.state !== "open") - Number(b.state !== "open"));
  const back = `calls?building=${building.code}`;

  return shell(
    <>
      {filter}
      <LeafCard className="mt-4">
        <p className="text-lg font-medium" data-testid="called">{fill(f.called, { done: called, all: list.lines.length })}</p>
        {date === today && due !== null && <p className="text-sm text-nvs-grey">{fill(f.callsDue, { time: clock(due) })}</p>}
        {date !== today && <p className="text-sm text-nvs-grey">{f.notToday}</p>}
        {list.openClasses.length > 0 && (
          <p className="mt-2 text-sm" data-testid="registers-open">{f.openClasses}: <bdi>{list.openClasses.join(", ")}</bdi></p>
        )}
      </LeafCard>
      {lines.length === 0 && <p className="mt-4 text-sm" data-testid="no-calls">{f.callsNone}</p>}
      <ul className="mt-4 space-y-3">
        {lines.map((l) => (
          <li key={l.student.id} id={`call-${l.student.no}`} data-testid={`call-${l.student.no}`} className={`rounded-leaf border bg-white p-4 ${l.state === "open" ? "border-nvs-red" : "border-nvs-line"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  <Link href={`/${locale}/students/${l.student.no}`} className="underline">{name(l.student)}</Link>{" "}
                  <bdi className="text-sm font-normal text-nvs-grey">{l.student.classCode}</bdi>
                </p>
                <p className="text-sm text-nvs-grey">{fill(f.inARow, { n: l.inARow })}</p>
              </div>
              <span data-testid="call-state" className={`rounded-full px-3 py-1 text-xs font-medium ${STATE[l.state]}`}>{f.callStates[l.state]}</span>
            </div>
            {l.guardians.length === 0 && <p className="mt-2 text-sm text-nvs-red">{f.noGuardians}</p>}
            <ul className="mt-3 space-y-2 text-sm">
              {l.guardians.map((g) => {
                const tried = l.attempts.filter((a) => a.guardian_id === g.id);
                return (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>{g.name} ({pick(relations, g.relation)})</span>
                    <a href={`tel:${g.phone}`} dir="ltr" className={buttonLight}>{formatPhone(g.phone)}</a>
                    {tried.map((a) => <span key={a.id} className="text-nvs-grey"><bdi>{a.at_time}</bdi> {pick(f.outcomes, a.outcome)}</span>)}
                  </li>
                );
              })}
            </ul>
            {l.attempts.filter((a) => a.outcome === "reached").map((a) => (
              <p key={a.id} className="mt-2 text-sm" data-testid="given-reason">
                <bdi>{a.at_time}</bdi> <bdi>{a.person}</bdi>: <bdi>{a.given_reason ?? a.summary}</bdi>
              </p>
            ))}
            {writes && (
              <details className="mt-3 text-sm" open={l.state === "open"}>
                <summary className="cursor-pointer underline">{f.logCall}</summary>
                <form action={logContact} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="lang" value={locale} />
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="errorBack" value={`${back}#call-${l.student.no}`} />
                  <input type="hidden" name="student" value={l.student.id} />
                  <input type="hidden" name="reason" value="absence" />
                  <label className="flex flex-col gap-1">
                    {f.guardian}
                    <select name="guardian" required className={input} defaultValue={l.guardians.find((g) => !l.attempts.some((a) => a.guardian_id === g.id))?.id}>
                      {l.guardians.map((g) => <option key={g.id} value={g.id}>{g.name} ({pick(relations, g.relation)})</option>)}
                      <option value="OTHER">{f.otherPerson}</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    {f.outcome}
                    <select name="outcome" required defaultValue="" className={input}>
                      <option value="" disabled />
                      {CONTACT_OUTCOMES.map((o) => <option key={o} value={o}>{f.outcomes[o]}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    {f.givenReason}
                    <input type="text" name="givenReason" maxLength={300} className={input} />
                  </label>
                  <label className="flex flex-col gap-1">
                    {f.otherName}
                    <input type="text" name="person" maxLength={120} className={input} />
                  </label>
                  <p className="text-xs text-nvs-grey sm:col-span-2">{f.givenHint}</p>
                  <label className="flex items-center gap-2"><input type="checkbox" name="actionNeeded" className="size-5" />{f.actionNeeded}</label>
                  <div className="sm:text-end"><button type="submit" className={button}>{f.save}</button></div>
                  <SignNote className="sm:col-span-2" />
                </form>
              </details>
            )}
          </li>
        ))}
      </ul>
      {list.excused.length > 0 && (
        <p className="mt-4 text-sm text-nvs-grey" data-testid="excused">{f.excusedNote}: {list.excused.map((s) => `${name(s)} (${s.classCode})`).join(ar ? "، " : ", ")}</p>
      )}
    </>,
  );
}

export default function CallsPage(props: PageProps<"/[lang]/calls">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CallsContent {...props} />
    </Suspense>
  );
}
