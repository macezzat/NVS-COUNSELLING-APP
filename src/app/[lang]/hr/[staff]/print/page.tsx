import { Suspense, type ReactNode } from "react";
import { stamp } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { levelTitle, stateText } from "@/components/duty/text";
import { caseState, decisionText, introText, stepDetail, taskName } from "@/components/hr/text";
import { PageLoading } from "@/components/PageLoading";
import { Both, noBreak, Pair } from "@/components/print/Both";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell } from "@/components/shell/AppShell";
import { SignedFoot } from "@/components/signature/Signed";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import arText from "@/i18n/dictionaries/ar.json";
import enText from "@/i18n/dictionaries/en.json";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadRecord, mayOpenRecord, openRecord, recordPerson, stepsOf } from "@/lib/hr/load";
import { hrLimits, type CaseStep } from "@/lib/hr/rules";
import { weekEnd } from "@/lib/lessons/follow-up";
import { loadSigned } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const cell = "border border-gray-400 px-1 py-0.5 align-top text-start";

/** A staff record (or, for HR, its archive) on A4, in English and Arabic, with the signatures of the HR steps. */
async function PrintRecordContent({ params, searchParams }: PageProps<"/[lang]/hr/[staff]/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [{ staff }, query] = await Promise.all([params, searchParams]);
  const archive = query.archive === "1";
  const current = await currentSetup();
  if (!current || !UUID.test(staff) || !mayOpenRecord(user, staff, archive)) return <NoAccess user={user} text={t.hr.notFound} />;
  const supabase = await createClient();
  const person = await recordPerson(supabase, user, staff);
  if (!person) return <NoAccess user={user} text={t.hr.notFound} />;
  await openRecord(supabase, staff, archive);
  const today = schoolToday().toISOString().slice(0, 10);
  const data = await loadRecord(supabase, staff, archive, { today, yearId: current.yearId, escMonths: hrLimits(current.setup.targets).escMonths });
  const { data: stepIds } = data.cases.length
    ? await supabase.from("hr_case_steps").select("id").in("case_id", data.cases.map((c) => c.id))
    : { data: [] };
  const signed = await loadSigned(supabase, "hr_case_steps", (stepIds ?? []).map((x) => x.id));
  const [E, A, DE, DA] = [enText.hr, arText.hr, enText.duty, arText.duty];
  const th = (en: string, ar: string) => (
    <th className={`${cell} bg-gray-100 font-medium`}>
      <Pair en={en} ar={ar} />
    </th>
  );
  const part = (en: string, ar: string) => (
    <h2 className="mt-3 mb-1 flex break-after-avoid justify-between font-semibold">
      <span>{en}</span>
      <span className="ar" dir="rtl">
        {ar}
      </span>
    </h2>
  );
  const none = (en: string, ar: string): ReactNode => (
    <p className="border border-gray-400 px-2 py-1">
      <Pair en={en} ar={ar} />
    </p>
  );

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[8.5pt]" data-testid="print-record">
          <PrintHeader title={archive ? E.printArchive : E.printTitle} titleAr={archive ? A.printArchive : A.printTitle} />
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                {th(DE.staffMember, DA.staffMember)}
                <td className={cell}>
                  <Pair en={person.nameEn} ar={person.nameAr} />
                </td>
              </tr>
              <tr>
                {th(E.printedOn.replace(" {date}", ""), A.printedOn.replace(" {date}", ""))}
                <td className={cell}>{noBreak(today)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-1">
            <Both en={introText(E, archive, false, hrLimits(current.setup.targets).escMonths)} ar={introText(A, archive, false, hrLimits(current.setup.targets).escMonths)} />
          </p>

          {part(E.escalations, A.escalations)}
          {!data.warnings.length ? (
            none(E.noEscalations, A.noEscalations)
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {th(DE.weekHead, DA.weekHead)}
                  {th(DE.level.replace(" {n}", ""), DA.level.replace(" {n}", ""))}
                  {th(DE.department, DA.department)}
                  {th(DE.statusHead, DA.statusHead)}
                </tr>
              </thead>
              <tbody>
                {data.warnings.map((w) => (
                  <tr key={w.id} className="break-inside-avoid">
                    <td className={cell}>
                      {noBreak(w.week_start)} / {noBreak(weekEnd(w.week_start))}
                    </td>
                    <td className={cell}>
                      <Pair en={`${w.level}: ${levelTitle(DE, w.level)}`} ar={levelTitle(DA, w.level)} />
                    </td>
                    <td className={cell}>
                      <Pair en={w.department_en} ar={w.department_ar} />
                    </td>
                    <td className={cell}>
                      <Pair en={stateText(DE, w)} ar={stateText(DA, w)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {part(E.lateDuties, A.lateDuties)}
          {!data.late.length ? (
            none(E.noLateDuties, A.noLateDuties)
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {th(enText.lessons.date, arText.lessons.date)}
                  {th(E.taskN.replace(" {n}", ""), A.taskN.replace(" {n}", ""))}
                  {th(E.due.replace(" {time}", ""), A.due.replace(" {time}", ""))}
                  {th(E.done.replace(" {time}", ""), A.done.replace(" {time}", ""))}
                  {th(DE.level.replace(" {n}", ""), DA.level.replace(" {n}", ""))}
                </tr>
              </thead>
              <tbody>
                {data.late.map((l) => (
                  <tr key={l.id} className="break-inside-avoid">
                    <td className={cell}>
                      {noBreak(l.on_date)} · {l.building_code}
                    </td>
                    <td className={cell}>
                      <Pair en={`${l.task_no}: ${taskName(l.task_no, false)}${l.slot ? ` (${l.slot})` : ""}${l.covering ? `, ${E.covering}` : ""}`} ar={taskName(l.task_no, true)} />
                    </td>
                    <td className={cell}>{stamp(l.due_at)}</td>
                    <td className={cell}>{l.done_at ? stamp(l.done_at) : <Pair en={E.notDone} ar={A.notDone} />}</td>
                    <td className={cell}>{l.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {part(E.cases, A.cases)}
          {!data.cases.length
            ? none(E.noCases, A.noCases)
            : data.cases.map((c) => (
                <div key={c.id} className="mb-2 break-inside-avoid border border-gray-400 px-2 py-1">
                  <p className="font-medium">
                    <Pair
                      en={`${E.kinds[c.kind as "hr" | "principal"]}${c.decision ? `: ${decisionText(E, c.decision)}` : ""}. ${caseState(E, c)}`}
                      ar={`${A.kinds[c.kind as "hr" | "principal"]}${c.decision ? `: ${decisionText(A, c.decision)}` : ""}`}
                    />
                  </p>
                  <p className="text-gray-600">{fill(E.caseOf, { n: c.level, week: noBreak(c.week_start) })}</p>
                  {stepsOf(c).map((s) => (
                    <div key={s.step} className="mt-1">
                      <Pair en={`${E.steps[s.step as CaseStep]}, ${noBreak(s.on)}${stepDetail(E, s) ? `: ${stepDetail(E, s)}` : ""}`} ar={A.steps[s.step as CaseStep]} />
                      {s.body && (
                        <p className="whitespace-pre-line" dir="auto">
                          {s.body}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ))}
          <p className="mt-1 text-gray-600">
            <Both en={E.noChange} ar={A.noChange} />
          </p>
          <SignedFoot signed={signed} />
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintRecordPage(props: PageProps<"/[lang]/hr/[staff]/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintRecordContent {...props} />
    </Suspense>
  );
}
