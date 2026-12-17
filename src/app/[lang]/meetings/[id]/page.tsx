import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName } from "@/components/duty/text";
import { CalendarEntry } from "@/components/meetings/CalendarEntry";
import { ahead, longDate, meetingTitle, span, stampLong, statusText, type MeetingStrings } from "@/components/meetings/text";
import { PageLoading } from "@/components/PageLoading";
import { noBreak } from "@/components/print/Both";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { SignedLines, SignNote } from "@/components/signature/Signed";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { findTimes, loadDirectory, loadMeeting, loadMeetingPeople, loadMyCalendar, loadSuggestions, type MeetingPerson } from "@/lib/meetings/load";
import { LENGTHS, local, overlaps } from "@/lib/meetings/rules";
import { loadSigned } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";
import { addPerson, answerMeeting, cancelMeeting, changeMeeting, setFinalTime, setRequired } from "../actions";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** One meeting: the request and one's own answer, who has answered, and the tools of whoever called it. */
async function MeetingContent({ params, searchParams }: PageProps<"/[lang]/meetings/[id]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [m, ar, weekdays] = [t.meetings, locale === "ar", t.year.weekdays];
  const supabase = await createClient();
  const row = UUID.test(id) ? await loadMeeting(supabase, id) : undefined;
  if (!row) return <NoAccess user={user} text={m.notFound} />;
  // Opening the request is recorded (when it was seen), not signed.
  if (row.my_answer) await supabase.rpc("see_meeting", { p_id: id });
  const future = (row.status === "proposed" || row.status === "confirmed") && ahead(row.starts_at);
  const minutes = Math.round((Date.parse(row.ends_at) - Date.parse(row.starts_at)) / 60_000);
  const date = stampDate(row.starts_at);
  const [people, suggestions, day, setup] = await Promise.all([
    loadMeetingPeople(supabase, id),
    loadSuggestions(supabase, row),
    row.my_answer && future ? loadMyCalendar(supabase, date, date) : [],
    currentSetup().then((c) => c?.setup),
  ]);
  const manages = row.runs && future;
  const [free, directory, calls, answers] = await Promise.all([
    manages && setup ? findTimes(supabase, setup, [row.organiser_id, ...people.filter((p) => p.required).map((p) => p.staff_id)], minutes, id) : [],
    manages ? loadDirectory(supabase) : [],
    loadSigned(supabase, "meetings", [id]),
    loadSigned(supabase, "meeting_people", people.map((p) => p.id)),
  ]);
  const nameOf = (p: Pick<MeetingPerson, "name_en" | "name_ar">) => personName(ar, p.name_en, p.name_ar);
  // The answers of this round only; the earlier ones are on the printed notice.
  const signed = [
    { what: m.signed.called, signed: row.final_at ? undefined : signedField(calls, "sent_at") },
    { what: m.signed.final, signed: row.final_at ? signedField(calls, "final_at") : undefined },
    ...people.map((p) => ({ what: m.signed.answer, signed: p.answered_at ? signedField(answers.filter((a) => a.entity_id === p.id), "answered_at") : undefined })),
    { what: m.signed.cancelled, signed: row.status === "cancelled" ? signedField(calls, "closed_at") : undefined },
  ].flatMap((x) => (x.signed ? [{ what: x.what, signed: x.signed }] : []));
  const errors = m.errors as Record<string, string>;
  const answerText = (a: string) => m.answers[a as keyof MeetingStrings["answers"]];

  const mine = day.filter((r) => r.ref !== row.id);
  const range = { start: Date.parse(row.starts_at), end: Date.parse(row.ends_at) };
  const hits = mine.filter((r) => overlaps({ start: Date.parse(r.starts_at), end: Date.parse(r.ends_at) }, range) && !(r.kind === "meeting" && r.state !== "confirmed"));
  const clash = hits.some((r) => r.kind === "lesson" || r.kind === "cover")
    ? m.clashLesson
    : hits.some((r) => ["meeting", "own", "absence"].includes(r.kind))
      ? m.clashOther
      : hits.length
        ? m.clashDuty
        : null;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="id" value={row.id} />
    </>
  );
  const timeFields = (
    <div className="flex flex-wrap gap-3">
      <label className="flex flex-col gap-1">
        {m.date}
        <input type="date" name="date" required min={isoToday()} defaultValue={date} className={input} />
      </label>
      <label className="flex flex-col gap-1">
        {m.time}
        <input type="time" name="time" required defaultValue={stamp(row.starts_at)} className={input} />
      </label>
      <label className="flex flex-col gap-1">
        {m.length}
        <select name="minutes" defaultValue={minutes} className={input}>
          {[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((n) => (
            <option key={n} value={n}>
              {fill(m.minutesN, { n })}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-52 flex-1 flex-col gap-1">
        {m.place}
        <input name="place" required maxLength={200} defaultValue={row.place} className={input} dir="auto" />
      </label>
    </div>
  );
  const whoIs = (staff: string) => (staff === user.id ? m.you : nameOf(people.find((p) => p.staff_id === staff) ?? { name_en: row.organiser_en, name_ar: row.organiser_ar }));
  // After the save button, so that the Enter key saves the form as it stands.
  const freeButtons = free.length > 0 && (
    <div className="space-y-2" data-testid="free-times">
      <p>{m.orFree}</p>
      <div className="flex flex-wrap gap-2">
        {free.map((x) => {
          const [from, to] = [local(x.start), local(x.end)];
          return (
            <button key={x.start} type="submit" name="when" value={`${from.date} ${from.time}`} className="rounded-lg border border-nvs-line bg-white px-3 py-2 text-start hover:border-nvs-blue">
              <span className="block text-xs">{longDate(from.date, weekdays, ar)}</span>
              <bdi dir="ltr" className="font-medium">
                {from.time}&ndash;{to.time}
              </bdi>
              {x.onDuty.length > 0 && <span className="block text-xs">{fill(m.onDutyThen, { names: x.onDuty.map(whoIs).join(ar ? "، " : ", ") })}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
  const approved = row.my_answer === "approved";
  const invited = new Set([row.organiser_id, ...people.map((p) => p.staff_id)]);

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl space-y-5 p-4 text-sm sm:p-6">
        <div className="flex flex-wrap justify-between gap-3">
          <Link href={`/${locale}/calendar?date=${date}`} className="underline">
            {m.back}
          </Link>
          <span className="flex flex-wrap gap-4">
            {row.status === "confirmed" && (
              <a href={`/api/calendar?lang=${locale}&meeting=${row.id}`} className="underline">
                {m.icsOne}
              </a>
            )}
            <Link href={`/${locale}/meetings/${row.id}/print`} className="underline">
              {m.printNotice}
            </Link>
          </span>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-nvs-red" data-testid="meeting-status">
            {statusText(m, row)}
          </p>
          <h1 className="text-2xl font-medium" dir="auto">
            {meetingTitle(m, row)}
          </h1>
        </div>
        <Flash ok={query.sent ? m.sent : query.saved ? m.saved : null} error={typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null} />

        <LeafCard accent={row.status === "proposed"}>
          <p className="text-base font-medium" data-testid="meeting-time">
            {stampLong(row.starts_at, weekdays, ar)} · <bdi dir="ltr">{span(row.starts_at, row.ends_at)}</bdi>
          </p>
          <p className="mt-1" dir="auto" data-testid="meeting-place">
            {row.place}
          </p>
          <p className="mt-1 text-nvs-grey">
            {m.calledBy}: {personName(ar, row.organiser_en, row.organiser_ar)}
          </p>
          {row.notes && (
            <p className="mt-3 whitespace-pre-line" dir="auto">
              {row.notes}
            </p>
          )}
          {row.final_at && row.about_me && <p className="mt-3">{m.finalNote}</p>}
          {row.status === "proposed" && future && (
            <p className="mt-3 text-nvs-grey">
              {fill(m.waitingN, { n: row.waiting })}
              {row.reply_due_at && ` · ${fill(m.answerByLine, { date: noBreak(stampDate(row.reply_due_at)), time: stamp(row.reply_due_at) })}`}
            </p>
          )}
          {row.close_reason && <p className="mt-3">{fill(m.reasonOf, { reason: row.close_reason })}</p>}
          {row.warning_id && (
            <Link href={`/${locale}/warnings/${row.warning_id}`} className="mt-3 inline-block underline">
              {m.openEscalation}
            </Link>
          )}
        </LeafCard>

        {row.my_answer && future && (
          <LeafCard accent={row.my_answer === "waiting"}>
            <div data-testid="my-answer" className="space-y-4">
              <h2 className="text-base font-medium">{m.yourAnswer}</h2>
              {row.my_answer !== "waiting" && (
                <p data-testid="answered">
                  <span className="font-medium">{answerText(row.my_answer)}</span>
                  {row.my_reason && <> · {fill(m.reasonOf, { reason: row.my_reason })}</>}
                  {suggestions
                    .filter((s) => s.staff_id === user.id)
                    .map((s) => (
                      <bdi key={s.starts_at} className="ms-2" dir="ltr">
                        {stampDate(s.starts_at)} {stamp(s.starts_at)}
                      </bdi>
                    ))}
                </p>
              )}
              {!approved && (
                <>
                  {clash && (
                    <p data-testid="clash" className="rounded-lg border border-nvs-red p-3">
                      {clash}
                    </p>
                  )}
                  <div className="space-y-2" data-testid="my-day">
                    <h3 className="font-medium">{fill(m.yourDay, { date })}</h3>
                    {!mine.length && <p className="text-nvs-grey">{m.nothingThen}</p>}
                    <div className="grid gap-2 sm:grid-cols-2">
                      {mine.map((r, i) => (
                        <CalendarEntry key={i} {...{ m, r, ar, locale }} />
                      ))}
                    </div>
                  </div>
                  <form action={answerMeeting} className="space-y-2">
                    {hidden}
                    <input type="hidden" name="answer" value="approved" />
                    <button type="submit" className={button}>
                      {row.final_at ? m.confirmFinal : m.approve}
                    </button>
                    <SignNote />
                  </form>
                </>
              )}
              <details data-testid="suggest">
                <summary className="cursor-pointer underline">{m.suggest}</summary>
                <form action={answerMeeting} className="mt-3 space-y-3">
                  {hidden}
                  <input type="hidden" name="answer" value="other_time" />
                  <p className="text-nvs-grey">{m.suggestNote}</p>
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="flex flex-wrap items-center gap-2">
                      <span className="w-16">{fill(m.timeN, { n })}</span>
                      <input type="date" name={`date${n}`} min={isoToday()} aria-label={`${fill(m.timeN, { n })}: ${m.date}`} className={input} />
                      <input type="time" name={`time${n}`} aria-label={`${fill(m.timeN, { n })}: ${m.time}`} className={input} />
                    </div>
                  ))}
                  <label className="flex flex-col gap-1">
                    {row.about_me ? m.suggestReasonNeeded : m.suggestReason}
                    <input name="reason" required={row.about_me} maxLength={500} className={input} dir="auto" />
                  </label>
                  <button type="submit" className={buttonLight}>
                    {m.suggestSend}
                  </button>
                </form>
              </details>
              {!row.about_me && (
                <details data-testid="decline">
                  <summary className="cursor-pointer underline">{approved ? m.cannotCome : m.decline}</summary>
                  <form action={answerMeeting} className="mt-3 flex flex-wrap items-end gap-3">
                    {hidden}
                    <input type="hidden" name="answer" value="declined" />
                    <label className="flex min-w-52 flex-1 flex-col gap-1">
                      {m.declineReason}
                      <input name="reason" required maxLength={500} className={input} dir="auto" />
                    </label>
                    <button type="submit" className={buttonLight}>
                      {m.decline}
                    </button>
                  </form>
                </details>
              )}
            </div>
          </LeafCard>
        )}

        {row.may_final && (
          <LeafCard accent>
            <form action={setFinalTime} className="space-y-3" data-testid="final-form">
              {hidden}
              <h2 className="text-base font-medium">{m.setFinal}</h2>
              <p className="text-nvs-grey">{m.setFinalNote}</p>
              {timeFields}
              <button type="submit" className={button}>
                {m.setFinal}
              </button>
              <SignNote />
              {freeButtons}
            </form>
          </LeafCard>
        )}

        {manages && suggestions.length > 0 && (
          <LeafCard>
            <h2 className="text-base font-medium">{m.suggestions}</h2>
            <ul className="mt-2 space-y-2" data-testid="suggestions">
              {suggestions.map((s) => {
                const x = local(Date.parse(s.starts_at));
                return (
                  <li key={`${s.staff_id}${s.starts_at}`} className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      {whoIs(s.staff_id)}: {longDate(x.date, weekdays, ar)}, <bdi>{x.time}</bdi>
                    </span>
                    {ahead(s.starts_at) && (
                      <form action={changeMeeting}>
                        {hidden}
                        <input type="hidden" name="subject" value={row.subject} />
                        <input type="hidden" name="notes" value={row.notes ?? ""} />
                        <input type="hidden" name="place" value={row.place} />
                        <input type="hidden" name="minutes" value={minutes} />
                        <button type="submit" name="when" value={`${x.date} ${x.time}`} className={buttonLight}>
                          {m.useTime}
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </LeafCard>
        )}

        <LeafCard>
          <h2 className="text-base font-medium">{m.people}</h2>
          <ul className="mt-2 divide-y divide-nvs-line" data-testid="people">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-medium">{nameOf(p)}</span> · {p.required ? m.required : m.optional}
                  </p>
                  <p className="text-xs text-nvs-grey">{ar ? p.posts_ar : p.posts_en}</p>
                  {p.reason && <p dir="auto">{fill(m.reasonOf, { reason: p.reason })}</p>}
                  {p.unavailable && <p className="text-nvs-red">{m.unavailable}</p>}
                </div>
                <div className="text-end">
                  <p className={p.answer === "approved" ? "font-medium" : ""}>{answerText(p.answer)}</p>
                  <p className="text-xs text-nvs-grey">
                    {p.answered_at
                      ? fill(m.answeredAt, { date: stampDate(p.answered_at), time: stamp(p.answered_at) })
                      : p.seen_at
                        ? fill(m.seenAt, { date: stampDate(p.seen_at), time: stamp(p.seen_at) })
                        : row.runs && m.notSeen}
                  </p>
                  {manages && !p.about && (
                    <form action={setRequired}>
                      {hidden}
                      <input type="hidden" name="staff" value={p.staff_id} />
                      <input type="hidden" name="required" value={p.required ? "0" : "1"} />
                      <button type="submit" className="text-xs underline" aria-label={`${p.required ? m.makeOptional : m.makeRequired}: ${nameOf(p)}`}>
                        {p.required ? m.makeOptional : m.makeRequired}
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {manages && (
            <details className="mt-3" data-testid="add-person">
              <summary className="cursor-pointer underline">{m.addPerson}</summary>
              <form action={addPerson} className="mt-3 flex flex-wrap items-end gap-3">
                {hidden}
                <select name="staff" required defaultValue="" aria-label={m.choosePerson} className={`${input} max-w-full`}>
                  <option value="" disabled>
                    {m.choosePerson}
                  </option>
                  {directory
                    .filter((s) => !invited.has(s.staff_id))
                    .map((s) => (
                      <option key={s.staff_id} value={s.staff_id}>
                        {personName(ar, s.name_en, s.name_ar)}
                      </option>
                    ))}
                </select>
                <select name="required" defaultValue="1" aria-label={m.required} className={input}>
                  <option value="1">{m.required}</option>
                  <option value="0">{m.optional}</option>
                </select>
                <button type="submit" className={buttonLight}>
                  {m.add}
                </button>
              </form>
            </details>
          )}
        </LeafCard>

        {manages && (
          <LeafCard className="space-y-4">
            <details data-testid="change">
              <summary className="cursor-pointer font-medium">{m.change}</summary>
              <form action={changeMeeting} className="mt-3 space-y-3">
                {hidden}
                <p className="text-nvs-grey">{m.changeNote}</p>
                {row.kind === "staff" && (
                  <label className="flex flex-col gap-1">
                    {m.subject}
                    <input name="subject" required maxLength={200} defaultValue={row.subject} className={input} dir="auto" />
                  </label>
                )}
                {timeFields}
                <label className="flex flex-col gap-1">
                  {m.notes}
                  <textarea name="notes" rows={2} maxLength={2000} defaultValue={row.notes ?? ""} className={input} dir="auto" />
                </label>
                <button type="submit" className={button}>
                  {m.save}
                </button>
                <SignNote />
                {freeButtons}
              </form>
            </details>
            <details data-testid="cancel">
              <summary className="cursor-pointer font-medium">{m.cancel}</summary>
              <form action={cancelMeeting} className="mt-3 flex flex-wrap items-end gap-3">
                {hidden}
                <label className="flex min-w-52 flex-1 flex-col gap-1">
                  {m.cancelReason}
                  <input name="reason" required maxLength={300} className={input} dir="auto" />
                </label>
                <button type="submit" className={buttonLight}>
                  {m.cancel}
                </button>
              </form>
            </details>
          </LeafCard>
        )}

        {signed.length > 0 && (
          <LeafCard>
            <h2 className="mb-3 text-base font-medium">{t.signature.signedHead}</h2>
            <SignedLines items={signed} />
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function MeetingPage(props: PageProps<"/[lang]/meetings/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <MeetingContent {...props} />
    </Suspense>
  );
}
