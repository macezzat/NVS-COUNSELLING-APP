import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell } from "@/components/shell/AppShell";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import en from "@/i18n/dictionaries/en.json";
import ar from "@/i18n/dictionaries/ar.json";

/** Checks the A4 print layout. Invented sample rows only; no real student data. */
const rows = [
  { cls: "1A", students: 24, present: 22, absent: 1, late: 1 },
  { cls: "1B", students: 23, present: 23, absent: 0, late: 0 },
  { cls: "2A", students: 25, present: 23, absent: 2, late: 0 },
];

async function PrintPreviewContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  // Printed forms are bilingual whatever the screen language: English, then Arabic.
  const both = (key: keyof typeof en.print) =>
    `${en.print[key]} / ${ar.print[key]}`;
  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] justify-end">
          <PrintButton label={t.print.print} />
        </div>
        <section className="print-page">
          <PrintHeader title={en.print.title} titleAr={ar.print.title} />
          <p className="mb-3 text-sm">
            {both("building")}: ______ &nbsp;&nbsp; {both("date")}: ______
          </p>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-nvs-blue text-white">
                {(
                  ["class", "students", "present", "absent", "late"] as const
                ).map((k) => (
                  <th key={k} className="border border-nvs-blue p-1 text-start">
                    {both(k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.cls}>
                  <td className="border border-nvs-line p-1">{r.cls}</td>
                  <td className="border border-nvs-line p-1">{r.students}</td>
                  <td className="border border-nvs-line p-1">{r.present}</td>
                  <td className="border border-nvs-line p-1">{r.absent}</td>
                  <td className="border border-nvs-line p-1">{r.late}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-10 text-sm">
            {both("signature")}: ____________________
          </p>
        </section>
      </main>
    </AppShell>
  );
}

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function PrintPreview() {
  return (
    <Suspense fallback={<PageLoading />}>
      <PrintPreviewContent />
    </Suspense>
  );
}
