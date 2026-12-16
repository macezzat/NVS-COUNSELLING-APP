import { Suspense, type ReactNode } from "react";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { ALONE } from "@/lib/attendance/rules";
import { requireUser } from "@/lib/auth/session";
import { SignedPicture, SignedText } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";

/** Late slip: the top third of an A4 page, with a cut line. The access rules decide who can read it. */
async function SlipContent({ searchParams }: PageProps<"/[lang]/late/print">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const { id } = await searchParams;
  const supabase = await createClient();
  const { data: slip } =
    typeof id === "string"
      ? await supabase
          .from("late_arrivals")
          .select("id, on_date, arrived_at, reason_code, reason_text, brought_by, parent_informed, academic_year_id, student_id, recorded_by, students(student_no, name_en, name_ar)")
          .eq("id", id)
          .is("cancelled_at", null)
          .maybeSingle()
      : { data: null };
  if (!slip?.students) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>
            <p data-testid="not-found">{t.late.notFound}</p>
          </LeafCard>
        </main>
      </AppShell>
    );
  }
  const { data: enrolment } = await supabase
    .from("student_enrolments")
    .select("class_code")
    .eq("academic_year_id", slip.academic_year_id)
    .eq("student_id", slip.student_id)
    .maybeSingle();
  const signed = (await loadSigned(supabase, "late_arrivals", [slip.id]))[0];
  const E = en.late;
  const A = ar.late;
  const reasonE = (E.reasons as Record<string, string>)[slip.reason_code];
  const reasonA = (A.reasons as Record<string, string>)[slip.reason_code];
  const alone = slip.brought_by === ALONE;
  const rows: [string, string, ReactNode][] = [
    [en.attendance.student, ar.attendance.student, `${slip.students.name_en} / ${slip.students.name_ar} (${slip.students.student_no})`],
    [en.attendance.class, ar.attendance.class, enrolment?.class_code ?? ""],
    [en.attendance.date, ar.attendance.date, slip.on_date],
    [E.time, A.time, slip.arrived_at.slice(0, 5)],
    [E.reason, A.reason, `${reasonE} / ${reasonA}${slip.reason_text ? `: ${slip.reason_text}` : ""}`],
    [E.broughtBy, A.broughtBy, alone ? `${E.cameAlone} / ${A.cameAlone}` : slip.brought_by],
    [E.parentInformed, A.parentInformed, slip.parent_informed ? `${E.yes} / ${A.yes}` : `${E.no} / ${A.no}`],
    [E.recordedBy, A.recordedBy, signed ? <div key="signed" className="text-[7.5pt]"><SignedPicture s={signed} /><SignedText s={signed} /></div> : "____________________"],
  ];

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-slip">
          <PrintHeader title={E.slipTitle} titleAr={A.slipTitle} />
          <table className="w-full border-collapse">
            <tbody>
              {rows.map(([e, a, value]) => (
                <tr key={e}>
                  <th className="w-1/3 border border-gray-400 p-1 text-left font-medium">
                    {e} / <span className="ar">{a}</span>
                  </th>
                  <td className="border border-gray-400 p-1">
                    <bdi>{value}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 font-medium">
            {E.slipText} / <span className="ar">{A.slipText}</span>
          </p>
          <p className="mt-4 border-t border-dashed border-gray-500 pt-1 text-center text-[7pt] text-gray-600">
            {E.cut} / <span className="ar">{A.cut}</span>
          </p>
        </section>
      </main>
    </AppShell>
  );
}

export default function SlipPage(props: PageProps<"/[lang]/late/print">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SlipContent {...props} />
    </Suspense>
  );
}
