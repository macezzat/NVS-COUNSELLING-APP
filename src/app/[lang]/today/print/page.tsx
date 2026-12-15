import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { clock, slotLabel, splitTitle } from "@/components/control/text";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { buildingsFor } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday, loadControlDay } from "@/lib/control/load";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Keep a date on one line (non-breaking hyphens). */
const noBreak = (iso: string) => iso.replaceAll("-", "\u2011");
const cell = "border border-gray-400 p-1 align-top";

/** A building's day on A4, bilingual, on the official letterhead. */
async function DayPrintContent({ searchParams }: PageProps<"/[lang]/today/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const current = await currentSetup();
  const allowed = buildingsFor(user, "building.read");
  const code = typeof params.building === "string" && (allowed === "all" || allowed.includes(params.building)) ? params.building : null;
  const date = typeof params.date === "string" && DATE.test(params.date) ? params.date : isoToday();
  const [day] = current && code ? await loadControlDay(current.setup, date, [code]) : [];
  if (!current || !day) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{current ? t.control.noBuilding : t.control.noYear}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const E = en.control;
  const A = ar.control;
  const both = (e: string, a: string) => (
    <>
      {e}
      {a && <span className="ar block">{a}</span>}
    </>
  );

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-day">
          <PrintHeader
            title={`${E.sheetTitle}: ${day.building.name}, ${noBreak(date)}`}
            titleAr={`${A.sheetTitle}: ⁦${day.building.name}⁩، ⁦${noBreak(date)}⁩`}
          />
          {day.absence && (
            <p className="mb-2">
              {both(
                `${E.absent.replace("{reason}", day.absence.reason)} ${day.absence.coverAssignedAt ? "" : E.noCover}`,
                `${A.absent.replace("{reason}", day.absence.reason)} ${day.absence.coverAssignedAt ? "" : A.noCover}`,
              )}
            </p>
          )}
          {!day.items.length ? (
            <p>{both(E.noDay, A.noDay)}</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className={cell}>{both(E.time, A.time)}</th>
                  <th className={cell}>No.</th>
                  <th className={cell}>{both(E.task, A.task)}</th>
                  <th className={cell}>{both(E.deadline.replace(" {time}", ""), A.deadline.replace(" {time}", ""))}</th>
                  <th className={cell}>{both(E.state, A.state)}</th>
                  <th className={cell}>{both(E.confirmedAt.replace(" {time}", ""), A.confirmedAt.replace(" {time}", ""))}</th>
                </tr>
              </thead>
              <tbody>
                {day.items.map((item) => {
                  const slotEn = slotLabel(item, current.setup, false);
                  const slotAr = slotLabel(item, current.setup, true);
                  return (
                    <tr key={`${item.taskNo}|${item.slot}`}>
                      <td className={cell}>{clock(item.startMinutes)}</td>
                      <td className={cell}>{item.taskNo}</td>
                      <td className={cell}>
                        {both(
                          (item.check ? en.lessons.checkTitle : item.case ? en.nav.followup : splitTitle(item.titleEn)[0]) + (slotEn ? ` (${slotEn})` : ""),
                          (item.check ? ar.lessons.checkTitle : item.case ? ar.nav.followup : splitTitle(item.titleAr)[0]) + (slotAr ? ` (${slotAr})` : ""),
                        )}
                      </td>
                      <td className={cell}>{item.kind === "coming" ? "" : clock(item.dueMinutes)}</td>
                      <td className={cell}>
                        {item.state
                          ? both(E.states[item.state], A.states[item.state])
                          : both(E.coming.replace("{step}", String(item.step ?? "")), A.coming.replace("{step}", String(item.step ?? "")))}
                      </td>
                      <td className={cell}>{item.doneMinutes !== null ? clock(item.doneMinutes) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </AppShell>
  );
}

export default function DayPrintPage(props: PageProps<"/[lang]/today/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <DayPrintContent {...props} />
    </Suspense>
  );
}
