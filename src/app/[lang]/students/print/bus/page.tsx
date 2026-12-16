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
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadRoutes, loadYearStudents } from "@/lib/students/load";
import { SignedFoot } from "@/components/signature/Signed";
import { loadSigned } from "@/lib/signature/load";
import { lastPerPerson } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const cell = "border border-gray-400 p-1 align-top";
const noBreak = (iso: string) => iso.replaceAll("-", "‑");

/** Bus roster of a building, by route, without ID numbers (replaces 04.5-REF-16; matrix task 12). */
async function BusRosterContent({ searchParams }: PageProps<"/[lang]/students/print/bus">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const allowed = buildingsFor(user, "students.read");
  const current = await currentSetup();
  const code = typeof params.building === "string" && (allowed === "all" || allowed.includes(params.building)) ? params.building : null;
  const building = current?.setup.buildings.find((b) => b.code === code);
  if (!current || !building) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{t.students.notFound}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const supabase = await createClient();
  const [students, routes] = await Promise.all([loadYearStudents(supabase, current.yearId, current.setup), loadRoutes(supabase, current.yearId)]);
  // Signed when today's check of this building was done in the app; otherwise the list is signed by hand.
  const { data: check } = await supabase.from("bus_checks").select("id").eq("academic_year_id", current.yearId).eq("building_code", building.code).eq("on_date", isoToday()).maybeSingle();
  const signed = check ? await loadSigned(supabase, "bus_checks", [check.id]) : [];
  const bus = students.filter((x) => x.buildingCode === building.code && x.bus && x.status === "enrolled");
  const byRoute = routes.map((r) => ({ route: r, students: bus.filter((x) => x.routeCode === r.code) })).filter((g) => g.students.length > 0);
  const E = en.students.print;
  const A = ar.students.print;
  const S = en.students;
  const SA = ar.students;
  const both = (e: string, a: string) => (
    <>
      {e}
      <span className="ar block">{a}</span>
    </>
  );
  const date = noBreak(isoToday());

  return (
    <AppShell user={user}>
      <main className="py-6 print:py-0">
        <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full justify-end">
          <PrintButton label={t.control.print} />
        </div>
        <section className="print-page text-[9pt]" data-testid="print-bus">
          <PrintHeader title={`${E.busTitle}: ${building.name}, ${date}`} titleAr={`${A.busTitle}: ⁦${building.name}⁩، ⁦${date}⁩`} />
          <p className="mb-2">{both(`${E.count.replace("{n}", String(bus.length))}. ${E.noIds}`, `${A.count.replace("{n}", String(bus.length))}. ${A.noIds}`)}</p>
          {byRoute.length === 0 ? (
            <p>{both(E.noBus, A.noBus)}</p>
          ) : (
            byRoute.map(({ route, students: list }) => (
              <div key={route.code} className="mb-4 break-inside-avoid" data-testid={`route-${route.code}`}>
                <h2 className="mb-1 font-semibold">
                  {route.code}: {route.nameEn} / <span className="ar">{route.nameAr}</span> ({list.length})
                </h2>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className={`${cell} w-8`}>#</th>
                      <th className={cell}>{both(S.nameEn, SA.nameEn)}</th>
                      <th className={cell}>{both(S.nameAr, SA.nameAr)}</th>
                      <th className={`${cell} w-14`}>{both(S.class, SA.class)}</th>
                      <th className={`${cell} w-16`}>{both(E.checked, A.checked)}</th>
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
                        <td className={cell}>{x.classCode}</td>
                        <td className={cell}></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
          <SignedFoot signed={lastPerPerson(signed)} />
        </section>
      </main>
    </AppShell>
  );
}

export default function BusRosterPage(props: PageProps<"/[lang]/students/print/bus">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <BusRosterContent {...props} />
    </Suspense>
  );
}
