import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { issuerName, levelTitle, personName, stateText } from "@/components/duty/text";
import { span, stampLong, statusText } from "@/components/meetings/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { OUTCOMES, warningState, weekEnd } from "@/lib/lessons/follow-up";
import { loadWarning, loadWarningLessons, recordMinutes } from "@/lib/lessons/follow-up-load";
import { meetingOfWarning, schedulesMeeting } from "@/lib/meetings/load";
import { loadReceipts, loadSigned, loadTexts } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";
import { cancelWarning, confirmReceipt, recordHrAction, recordOutcome, replyWarning } from "../actions";
import { SignedLines, SignNote } from "@/components/signature/Signed";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** One warning: what it is about, the teacher's reply, the decision of the post that issued it, HR, cancelling. */
async function WarningContent({ params, searchParams }: PageProps<"/[lang]/warnings/[id]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [d, s, ar] = [t.duty, t.lessons, locale === "ar"];
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const [current, w] = await Promise.all([currentSetup(), UUID.test(id) ? loadWarning(supabase, id) : undefined]);
  if (!current || !w) return <NoAccess user={user} text={d.warningNotFound} />;
  const [lessons, entries, receipts, texts, meeting] = await Promise.all([
    loadWarningLessons(supabase, id),
    loadSigned(supabase, "duty_warnings", [id]),
    loadReceipts(supabase, [id]),
    loadTexts(supabase),
    meetingOfWarning(supabase, id),
  ]);
  const meetingOpen = meeting?.status === "proposed" || meeting?.status === "confirmed";
  const receipt = receipts.get(id);
  const receiptText = texts.find((x) => x.code === "RECEIPT");
  const acts = t.signature.actions;
  const signed = [
    { what: acts.receipt, signed: receipt && (await loadSigned(supabase, "acknowledgements", [receipt.id]))[0] },
    { what: acts.reply, signed: signedField(entries, "reply") },
    { what: acts.outcome, signed: signedField(entries, "outcome_at") },
    { what: acts.hr, signed: signedField(entries, "hr_at") },
    { what: acts.cancel, signed: signedField(entries, "cancelled_at") },
  ].flatMap((x) => (x.signed ? [{ what: x.what, signed: x.signed }] : []));
  const errors = d.errors as Record<string, string>;
  const state = warningState(w);
  const level = String(w.level) as keyof typeof d.levels;
  const open = !w.cancelled_at;
  const canReply = w.mine && open && !w.outcome && !w.hr_text;
  const canDecide = w.acts && open && !w.hr_text;
  const needsReply = w.level < 3 && !w.reply;
  const outcomes = OUTCOMES[w.level];
  const outcomeText = (o: string) => d.outcomes[o as keyof typeof d.outcomes];
  const minutes = recordMinutes(current.setup);
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="id" value={w.id} />
    </>
  );
  const area = (name: string, label: string, value: string | null, max = 2000) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <textarea name={name} required rows={4} maxLength={max} defaultValue={value ?? ""} className={input} />
    </label>
  );

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap justify-between gap-3 text-sm">
          <Link href={`/${locale}/warnings`} className="underline">
            {d.backWarnings}
          </Link>
          <Link href={`/${locale}/warnings/${w.id}/print`} className="underline">
            {d.printWarning}
          </Link>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-nvs-red" data-testid="warning-level">
            {fill(d.level, { n: w.level })}
          </p>
          <h1 className="text-2xl font-medium">{levelTitle(d, w.level)}</h1>
          <p className="mt-1" data-testid="warning-person">
            {personName(ar, w.staff_en, w.staff_ar)} · {ar && w.department_ar ? w.department_ar : w.department_en}
          </p>
          <p className="mt-1 text-sm font-medium" data-testid="warning-state">
            {stateText(d, w)}
          </p>
        </div>
        <Flash ok={query.saved ? d.saved : null} error={typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null} />

        {w.cancelled_at && (
          <LeafCard>
            <p className="text-sm" data-testid="cancelled">
              {fill(d.cancelledBy, { name: personName(ar, w.cancelled_en, w.cancelled_ar), date: stampDate(w.cancelled_at), reason: w.cancel_reason ?? "" })}
            </p>
          </LeafCard>
        )}

        <LeafCard accent={state !== "cancelled" && state !== "done"}>
          <p>{fill(d.warningText, { from: w.week_start, to: weekEnd(w.week_start), n: w.lessons, minutes: minutes ?? "" })}</p>
          <p className="mt-2">{d.asks[level]}</p>
          <p className="mt-3 text-sm text-nvs-grey">
            {fill(d.autoIssued, { role: issuerName(d, w.issuer_role) })}
            {w.issuer_en && ` (${personName(ar, w.issuer_en, w.issuer_ar)})`} · <bdi>{stampDate(w.issued_at)}</bdi> · {d.earlier}: {w.earlier}
          </p>
          <h2 className="mt-4 text-sm font-medium">{d.lessonsOf}</h2>
          <ul className="mt-1 space-y-1 text-sm" data-testid="warning-lessons">
            {lessons.map((l) => (
              <li key={`${l.on_date}-${l.period}-${l.class_code}-${l.group_code}`}>
                <bdi>{l.on_date}</bdi> · {fill(s.period, { n: l.period })} · <bdi>{l.class_code}</bdi> · {ar && l.subject_ar ? l.subject_ar : l.subject_en}
                <span className="text-nvs-grey">
                  {" · "}
                  {l.excused ? d.excused : l.filled_at ? fill(d.filled, { time: stamp(l.filled_at), reason: l.late_reason ?? "" }) : d.notFilled}
                </span>
              </li>
            ))}
          </ul>
          {open && w.now_excused > 0 && (
            <p className="mt-3 text-sm text-nvs-red" data-testid="now-excused">
              {fill(d.excusedNow, { n: w.now_excused })}
            </p>
          )}
        </LeafCard>

        {open && (w.mine || !receipt) && (
          <LeafCard accent={w.mine && !receipt}>
            <h2 className="font-medium">{t.signature.receiptHead}</h2>
            {receipt || !w.mine ? (
              <p className="mt-2 text-sm" data-testid="receipt">
                {receipt ? fill(t.signature.receiptDone, { date: stampDate(receipt.at) }) : t.signature.receiptNone}
              </p>
            ) : (
              <form action={confirmReceipt} className="mt-2 space-y-3" data-testid="receipt-form">
                {hidden}
                <p className="text-sm">{ar ? receiptText?.body_ar : receiptText?.body_en}</p>
                <button type="submit" className={button}>
                  {t.signature.receiptButton}
                </button>
                <SignNote />
              </form>
            )}
          </LeafCard>
        )}

        {(w.level < 4 || w.mine || w.reply) && (
          <LeafCard>
            <h2 className="font-medium">{d.replyTitle[level]}</h2>
            {w.reply && !canReply && (
              <p className="mt-2 whitespace-pre-line text-sm" data-testid="reply">
                {w.reply}
              </p>
            )}
            {w.reply_at && <p className="mt-1 text-sm text-nvs-grey">{fill(d.writtenOn, { date: stampDate(w.reply_at) })}</p>}
            {!w.reply && !canReply && <p className="mt-2 text-sm text-nvs-grey">{d.noReply}</p>}
            {canReply && (
              <form action={replyWarning} className="mt-3 space-y-3" data-testid="reply-form">
                {hidden}
                {area("text", d.asks[level], w.reply)}
                <button type="submit" className={button}>
                  {d.sendReply}
                </button>
                <SignNote />
              </form>
            )}
          </LeafCard>
        )}

        {(meeting || schedulesMeeting(w, user)) && (
          <LeafCard>
            <div data-testid="warning-meeting">
              <h2 className="font-medium">{t.meetings.meetingHead}</h2>
              {meeting && (
                <p className="mt-2 text-sm">
                  {stampLong(meeting.starts_at, t.year.weekdays, ar)} · <bdi dir="ltr">{span(meeting.starts_at, meeting.ends_at)}</bdi> · <bdi>{meeting.place}</bdi>
                  <span className="block text-nvs-grey">
                    {statusText(t.meetings, meeting)} ·{" "}
                    <Link href={`/${locale}/meetings/${meeting.id}`} className="underline">
                      {t.meetings.openMeeting}
                    </Link>
                  </span>
                </p>
              )}
              {!meetingOpen && schedulesMeeting(w, user) && (
                <Link href={`/${locale}/meetings/new?warning=${w.id}`} className={`${buttonLight} mt-3 inline-block`}>
                  {t.meetings.schedule}
                </Link>
              )}
            </div>
          </LeafCard>
        )}

        {outcomes.length > 0 && (w.outcome || w.acts) && (
          <LeafCard>
            <h2 className="font-medium">{d.outcomeTitle[level as "1" | "2" | "3"]}</h2>
            {w.outcome && (
              <>
                <p className="mt-2 text-sm font-medium" data-testid="outcome">
                  {outcomeText(w.outcome)}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm">{w.outcome_text}</p>
                <p className="mt-1 text-sm text-nvs-grey">{fill(d.recordedBy, { name: personName(ar, w.outcome_en, w.outcome_ar), date: stampDate(w.outcome_at!) })}</p>
              </>
            )}
            {canDecide && needsReply && <p className="mt-2 text-sm text-nvs-grey">{d.waitReply}</p>}
            {canDecide && !needsReply && (
              <details className="mt-3" open={!w.outcome}>
                <summary className={w.outcome ? "cursor-pointer text-sm underline" : "hidden"}>{s.correctResult}</summary>
                <form action={recordOutcome} className="mt-3 space-y-3" data-testid="outcome-form">
                  {hidden}
                  {outcomes.length === 1 ? (
                    <input type="hidden" name="outcome" value={outcomes[0]} />
                  ) : (
                    <label className="flex flex-col gap-1 text-sm">
                      {d.decision}
                      <select name="outcome" required defaultValue={w.outcome ?? ""} className={input}>
                        <option value="" disabled>
                          {d.chooseDecision}
                        </option>
                        {outcomes.map((o) => (
                          <option key={o} value={o}>
                            {outcomeText(o)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {area("text", w.level === 3 ? d.minutesText : d.outcomeText, w.outcome_text)}
                  <button type="submit" className={button}>
                    {d.saveOutcome}
                  </button>
                  <SignNote />
                </form>
              </details>
            )}
          </LeafCard>
        )}

        {w.case_id && (
          <LeafCard accent>
            <h2 className="font-medium">{t.hr.caseTitle}</h2>
            <Link href={`/${locale}/hr/cases/${w.case_id}`} className="mt-2 inline-block text-sm underline" data-testid="open-case">
              {t.hr.openCase}
            </Link>
          </LeafCard>
        )}

        {(w.hr_text || (w.acts_hr && open && !w.case_id)) && (
          <LeafCard>
            <h2 className="font-medium">{d.hrTitle}</h2>
            {w.hr_text && (
              <p className="mt-2 whitespace-pre-line text-sm" data-testid="hr-text">
                {w.hr_text}
              </p>
            )}
            {w.hr_at && <p className="mt-1 text-sm text-nvs-grey">{fill(d.writtenOn, { date: stampDate(w.hr_at) })}</p>}
            {w.acts_hr && open && !w.case_id && (
              <form action={recordHrAction} className="mt-3 space-y-3" data-testid="hr-form">
                {hidden}
                {area("text", d.hrText, w.hr_text)}
                <button type="submit" className={button}>
                  {d.saveOutcome}
                </button>
                <SignNote />
              </form>
            )}
          </LeafCard>
        )}

        {signed.length > 0 && (
          <LeafCard>
            <h2 className="mb-3 font-medium">{t.signature.signedHead}</h2>
            <SignedLines items={signed} />
          </LeafCard>
        )}

        {w.cancels && open && (
          <details className="text-sm" data-testid="cancel">
            <summary className="cursor-pointer underline">{d.cancelTitle}</summary>
            <form action={cancelWarning} className="mt-3 flex flex-wrap items-end gap-3">
              {hidden}
              <p className="w-full text-nvs-grey">{d.cancelNote}</p>
              <label className="flex min-w-52 flex-1 flex-col gap-1">
                {d.cancelReason}
                <input name="reason" required maxLength={300} className={input} />
              </label>
              <button type="submit" className={buttonLight}>
                {d.cancel}
              </button>
              <SignNote className="w-full" />
            </form>
          </details>
        )}
      </main>
    </AppShell>
  );
}

export default function WarningPage(props: PageProps<"/[lang]/warnings/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <WarningContent {...props} />
    </Suspense>
  );
}
