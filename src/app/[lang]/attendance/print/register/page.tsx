import { Suspense } from "react";
import { dateParam, stamp } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { attendanceAccess, loadRegisterDay } from "@/lib/attendance/load";
import { countStatuses, STATUSES } from "@/lib/attendance/rules";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1 align-top";
const noBreak = (iso: string) => iso.replaceAll("-", "‑");

/** Daily class register for the file (bilingual, A4). */
async function PrintRegisterContent({ searchParams }: PageProps<"/[lang]/attendance/print/register">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const current = await currentSetup();
  const cls = current?.setup.classes.find((c) => c.code === params.class);
  if (!current || !cls || !attendanceAccess(user).sees(cls.buildingCode)) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{t.attendance.errors.class_unknown}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const date = dateParam(params.date, isoToday());
  const supabase = await createClient();
  const day = await loadRegisterDay(supabase, current.yearId, [cls.code], date);
  const register = day.registers.get(cls.code);
  const signed = register ? await loadSigned(supabase, "attendance_registers", [register.id]) : [];
  const done = register?.completedAt ?? null;
  const counts = countStatuses(day.students.length, [...day.entries.values()]);
  const E = en.attendance;
  const A = ar.attendance;
  const both = (e: string, a: string) => (
    <>
      {e}
      <span className="ar block">{a}</span>
    </>
  );
  const statusText = (status: string) =>
    both((E.statuses as Record<string, string>)[status], (A.statuses as Record<string, string>)[status]);

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-register">
          <PrintHeader
            title={`${E.registerPrintTitle}: ${cls.code}, ${noBreak(date)}`}
            titleAr={`${A.registerPrintTitle}: ⁦${cls.code}⁩، ⁦${noBreak(date)}⁩`}
          />
          <p className="mb-2 font-medium">
            {done ? both(fill(E.completedAt, { time: stamp(done) }), fill(A.completedAt, { time: stamp(done) })) : both(E.inProgress, A.inProgress)}
          </p>
          {done && (
            <p className="mb-2">
              {both(
                STATUSES.map((k) => `${E.statuses[k]}: ${counts[k]}`).join(" · "),
                STATUSES.map((k) => `${A.statuses[k]}: ${counts[k]}`).join(" · "),
              )}
            </p>
          )}
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className={`${cell} w-8`}>#</th>
                <th className={cell}>{both(en.students.nameEn, ar.students.nameEn)}</th>
                <th className={cell}>{both(en.students.nameAr, ar.students.nameAr)}</th>
                <th className={`${cell} w-28`}>{both(E.state, A.state)}</th>
                <th className={cell}>{both(E.notes, A.notes)}</th>
              </tr>
            </thead>
            <tbody>
              {day.students.map((x, i) => {
                const entry = day.entries.get(x.id);
                const status = entry?.status ?? (done ? "present" : null);
                return (
                  <tr key={x.id}>
                    <td className={cell}>{i + 1}</td>
                    <td className={cell}>{x.nameEn}</td>
                    <td className={`${cell} ar`} dir="rtl">
                      {x.nameAr}
                    </td>
                    <td className={cell}>{status && statusText(status)}</td>
                    <td className={cell}>
                      <bdi>{[entry?.arrivedAt, entry?.status === "excused" ? entry.excuseReason : null, entry?.changeReason].filter(Boolean).join("; ")}</bdi>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <SignedFoot signed={[done ? signedField(signed, "completed_at") : undefined]} />
        </section>
      </main>
    </AppShell>
  );
}

export default function PrintRegisterPage(props: PageProps<"/[lang]/attendance/print/register">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintRegisterContent {...props} />
    </Suspense>
  );
}
