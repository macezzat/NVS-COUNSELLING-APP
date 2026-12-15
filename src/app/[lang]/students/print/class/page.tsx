import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { PrintButton } from "@/components/print/PrintButton";
import { PrintHeader } from "@/components/print/PrintHeader";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { buildingsFor } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadYearStudents } from "@/lib/students/load";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1.5 align-top";

/** Class list for the classroom door (matrix task 7), English and Arabic names, no numbers. */
async function ClassListContent({ searchParams }: PageProps<"/[lang]/students/print/class">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const allowed = buildingsFor(user, "students.read");
  const current = await currentSetup();
  const klass = current?.setup.classes.find((c) => c.code === params.class && (allowed === "all" || allowed.includes(c.buildingCode)));
  if (!current || !klass) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{t.students.notFound}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const supabase = await createClient();
  const list = (await loadYearStudents(supabase, current.yearId, current.setup)).filter((x) => x.classCode === klass.code && x.status === "enrolled");
  const building = current.setup.buildings.find((b) => b.code === klass.buildingCode);
  const E = en.students;
  const A = ar.students;
  const where = [building?.name, klass.room].filter(Boolean).join(", ");

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[11pt]" data-testid="print-class">
          <PrintHeader title={`${E.print.classTitle}: ${klass.code}`} titleAr={`${A.print.classTitle}: ⁦${klass.code}⁩`} />
          <p className="mb-3 text-center text-4xl font-semibold">{klass.code}</p>
          <p className="mb-3">
            {where} · {E.print.count.replace("{n}", String(list.length))} / <span className="ar">{A.print.count.replace("{n}", String(list.length))}</span>
          </p>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className={`${cell} w-8`}>#</th>
                <th className={cell}>
                  {E.nameEn} <span className="ar block">{A.nameEn}</span>
                </th>
                <th className={cell}>
                  {E.nameAr} <span className="ar block">{A.nameAr}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((x, i) => (
                <tr key={x.no}>
                  <td className={cell}>{i + 1}</td>
                  <td className={cell}>{x.nameEn}</td>
                  <td className={`${cell} ar`} dir="rtl">
                    {x.nameAr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </AppShell>
  );
}

export default function ClassListPage(props: PageProps<"/[lang]/students/print/class">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ClassListContent {...props} />
    </Suspense>
  );
}
