import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName } from "@/components/duty/text";
import { StepForm } from "@/components/hr/StepForm";
import { caseState, decisionText, stepDetail } from "@/components/hr/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { SignedLines, SignNote } from "@/components/signature/Signed";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { loadCase, stepsOf } from "@/lib/hr/load";
import { DECISIONS, daysLeft, type CaseStep } from "@/lib/hr/rules";
import { loadSigned, loadTexts } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";
import { confirmCaseReceipt } from "../../actions";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** One HR case: the steps so far, the time limits, and the step that is the reader's to record. */
async function CaseContent({ params, searchParams }: PageProps<"/[lang]/hr/cases/[id]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [h, ar] = [t.hr, locale === "ar"];
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const c = UUID.test(id) ? await loadCase(supabase, id) : undefined;
  if (!c) return <NoAccess user={user} text={h.notFound} />;
  const today = schoolToday().toISOString().slice(0, 10);
  const steps = stepsOf(c);
  const { data: stepIds } = await supabase.from("hr_case_steps").select("id, step").eq("case_id", id);
  const [signedSteps, texts, receipt] = await Promise.all([
    loadSigned(supabase, "hr_case_steps", (stepIds ?? []).map((x) => x.id)),
    loadTexts(supabase),
    supabase.from("acknowledgements").select("id").eq("ref_entity", "hr_cases").eq("ref_id", id).maybeSingle(),
  ]);
  const receiptSigned = receipt.data ? (await loadSigned(supabase, "acknowledgements", [receipt.data.id]))[0] : undefined;
  const stepOf = new Map((stepIds ?? []).map((x) => [x.id, x.step]));
  const signed = [
    ...signedSteps.map((s) => ({ what: h.steps[stepOf.get(s.entity_id) as CaseStep], signed: s })),
    ...(receiptSigned ? [{ what: h.receiptHead, signed: receiptSigned }] : []),
  ];
  const receiptText = texts.find((x) => x.code === "RECEIPT");
  const next = c.next as CaseStep[];
  const errors = h.errors as Record<string, string>;
  const hr = c.acts;
  const strings = (step: CaseStep) => ({
    title: h.steps[step],
    // HR records a paper answer or complaint for the staff member: the help speaks to HR then.
    help: (!c.mine && (step === "answer" || step === "complaint") ? h.stepHelp[`${step}Hr`] : h.stepHelp[step as keyof typeof h.stepHelp]) ?? "",
    text: h.stepText, save: h.save, date: h.stepDate,
    decision: h.steps.decision, chooseDecision: h.chooseDecision, period: h.period, letter: h.letter, errors,
  });
  // Who records which step: the staff member answers and complains (HR may record a paper one); HR the rest.
  const mayRecord = (step: CaseStep) => hr || (c.mine && (step === "answer" || step === "complaint"));
  const decisions = DECISIONS.map((k) => [k, h.decisions[k]] as [string, string]);
  const due = (label: string, date: string | null, doneStep: CaseStep) =>
    date && (
      <li>
        {fill(label, { date })}
        {!steps.some((s) => s.step === doneStep) && daysLeft(today, date) < 0 && <span className="text-nvs-red"> · {h.overdue}</span>}
      </li>
    );
  const recordHref = can(user, "warnings.hr") || c.mine ? `/${locale}/hr/${c.staff_id}${c.archived ? "/archive" : ""}` : null;

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap justify-between gap-3 text-sm">
          {recordHref && (
            <Link href={recordHref} className="underline">
              {h.backRecord}
            </Link>
          )}
          {!c.archived && (
            <Link href={`/${locale}/warnings/${c.warning_id}`} className="underline">
              {h.openEscalation}
            </Link>
          )}
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-nvs-red">{h.kinds[c.kind as "hr" | "principal"]}</p>
          <h1 className="text-2xl font-medium" data-testid="case-person">
            {personName(ar, c.staff_en, c.staff_ar)}
          </h1>
          <p className="mt-1 text-sm text-nvs-grey">
            {fill(h.caseOf, { n: c.level, week: c.week_start })} · {fill(h.knownOn, { date: c.known_on })}
          </p>
          <p className="mt-1 text-sm font-medium" data-testid="case-state">
            {caseState(h, c)}
          </p>
        </div>
        <Flash ok={query.saved ? t.duty.saved : null} error={typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null} />

        <LeafCard>
          <ul className="space-y-1 text-sm" data-testid="case-dates">
            {due(h.startBy, c.start_by, "fault")}
            {due(h.decideBy, c.decide_by, "decision")}
            {due(h.complaintBy, c.complaint_by, "complaint")}
            {c.lift_from && <li>{fill(h.liftFrom, { date: c.lift_from })}</li>}
          </ul>
          <p className="mt-3 text-sm text-nvs-grey">{h.noChange}</p>
        </LeafCard>

        {steps.length > 0 && (
          <ol className="space-y-3" data-testid="case-steps">
            {steps.map((s) => (
              <li key={s.step}>
                <LeafCard>
                  <h2 className="font-medium">{h.steps[s.step]}</h2>
                  {stepDetail(h, s) && <p className="mt-1 text-sm font-medium">{stepDetail(h, s)}</p>}
                  {s.body && <p className="mt-2 whitespace-pre-line text-sm">{s.body}</p>}
                  <p className="mt-1 text-sm text-nvs-grey">{fill(h.by, { name: personName(ar, s.byEn, s.byAr), date: s.on })}</p>
                </LeafCard>
              </li>
            ))}
          </ol>
        )}

        {c.kind === "principal" && c.decision && !steps.some((s) => s.step === "told") && (
          <p className="text-sm">{decisionText(h, c.decision)}</p>
        )}

        {next.includes("told") && c.mine && (
          <LeafCard accent>
            <h2 className="font-medium">{h.receiptHead}</h2>
            <form action={confirmCaseReceipt} className="mt-2 space-y-3" data-testid="case-receipt">
              <input type="hidden" name="lang" value={locale} />
              <input type="hidden" name="id" value={c.id} />
              <p className="text-sm">
                {c.decision && decisionText(h, c.decision)}. {h.repeat}
              </p>
              <p className="text-sm">{ar ? receiptText?.body_ar : receiptText?.body_en}</p>
              <button type="submit" className={button}>
                {t.signature.receiptButton}
              </button>
              <SignNote />
            </form>
          </LeafCard>
        )}

        {next.filter(mayRecord).map((step) => (
          <LeafCard key={step} accent>
            {step === "told" && <p className="text-sm text-nvs-grey">{h.orLetter}</p>}
            <StepForm
              lang={locale}
              caseId={c.id}
              step={step}
              today={today}
              s={strings(step)}
              decisions={step === "decision" ? decisions : undefined}
              withText={step !== "told" && step !== "lifted"}
              letter={step === "told"}
              note={<SignNote />}
            />
          </LeafCard>
        ))}

        {signed.length > 0 && (
          <LeafCard>
            <h2 className="mb-3 font-medium">{t.signature.signedHead}</h2>
            <SignedLines items={signed} />
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function CasePage(props: PageProps<"/[lang]/hr/cases/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CaseContent {...props} />
    </Suspense>
  );
}
