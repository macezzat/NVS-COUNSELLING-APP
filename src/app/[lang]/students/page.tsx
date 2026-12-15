import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { buildingsFor, can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadYearStudents } from "@/lib/students/load";
import { nameKey } from "@/lib/students/parse";
import { createClient } from "@/lib/supabase/server";

const th = "border border-nvs-blue bg-nvs-blue p-1.5 text-start font-medium text-white";
const td = "border border-nvs-line p-1.5 align-top";
const field = "rounded-lg border border-nvs-line bg-white px-3 py-2 text-sm";

async function StudentsContent({ searchParams }: PageProps<"/[lang]/students">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const s = t.students;
  const allowed = buildingsFor(user, "students.read");
  const manager = can(user, "students.manage");
  if (allowed !== "all" && allowed.length === 0) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{t.notAuthorised.body}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const current = await currentSetup();
  if (!current) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>{s.noYear}</LeafCard>
        </main>
      </AppShell>
    );
  }
  const params = await searchParams;
  const { setup } = current;
  const buildings = setup.buildings.filter((b) => allowed === "all" || allowed.includes(b.code));
  const building = typeof params.building === "string" && buildings.some((b) => b.code === params.building) ? params.building : "";
  const classes = setup.classes.filter((c) => buildings.some((b) => b.code === c.buildingCode) && (!building || c.buildingCode === building));
  const klass = typeof params.class === "string" && classes.some((c) => c.code === params.class) ? params.class : "";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 60) : "";

  const supabase = await createClient();
  const all = (await loadYearStudents(supabase, current.yearId, setup)).filter((x) => buildings.some((b) => b.code === x.buildingCode));
  const shown = all.filter(
    (x) =>
      (!building || x.buildingCode === building) &&
      (!klass || x.classCode === klass) &&
      (!q || x.no.toLowerCase() === q.toLowerCase() || nameKey(x.nameEn).includes(nameKey(q)) || x.nameAr.includes(q)),
  );
  const enrolled = (code: string) => all.filter((x) => x.classCode === code && x.status === "enrolled").length;

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-6xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">{s.title}</h1>
            <p className="mt-1 text-nvs-grey">{s.intro}</p>
          </div>
          {manager && (
            <div className="flex flex-wrap gap-2">
              <Link href={`/${locale}/students/new`} className="rounded-full bg-nvs-blue px-4 py-2 text-sm text-white">
                {s.addStudent}
              </Link>
              <Link href={`/${locale}/admin/students`} className="rounded-full border border-nvs-blue px-4 py-2 text-sm">
                {s.importLink}
              </Link>
            </div>
          )}
        </div>

        <LeafCard className="mt-6">
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="flex flex-col gap-1 text-sm">
              {s.building}
              <select name="building" defaultValue={building} className={field}>
                <option value="">{s.allBuildings}</option>
                {buildings.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {s.class}
              <select name="class" defaultValue={klass} className={field}>
                <option value="">{s.allClasses}</option>
                {classes.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {s.search}
              <input name="q" defaultValue={q} placeholder={s.searchPlaceholder} className={field} />
            </label>
            <button type="submit" className="rounded-full bg-nvs-blue px-5 py-2 text-sm text-white">
              {s.show}
            </button>
          </form>
        </LeafCard>

        <LeafCard className="mt-6">
          {shown.length === 0 ? (
            <p data-testid="no-students">{s.none}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm" data-testid="students">
                <thead>
                  <tr>
                    <th className={th}>{s.no}</th>
                    <th className={th}>{s.nameEn}</th>
                    <th className={th}>{s.nameAr}</th>
                    <th className={th}>{s.class}</th>
                    <th className={th}>{s.route}</th>
                    <th className={th}>{s.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((x) => (
                    <tr key={x.no} data-testid={`student-${x.no}`} className={x.status === "left" ? "text-nvs-grey" : ""}>
                      <td className={td} dir="ltr">
                        <Link href={`/${locale}/students/${x.no}`} className="underline">
                          {x.no}
                        </Link>
                      </td>
                      <td className={td} dir="ltr">
                        {x.nameEn}
                      </td>
                      <td className={`${td} ar`} dir="rtl">
                        {x.nameAr}
                      </td>
                      <td className={td}>{x.classCode}</td>
                      <td className={td}>{x.bus ? x.routeCode : ""}</td>
                      <td className={td}>{x.status === "left" ? `${s.left} ${x.leftOn ?? ""}` : s.enrolled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LeafCard>

        <LeafCard className="mt-6">
          <h2 className="font-medium">{s.countsTitle}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm" data-testid="class-counts">
              <thead>
                <tr>
                  <th className={th}>{s.class}</th>
                  <th className={th}>{s.building}</th>
                  <th className={th}>{s.countApp}</th>
                  <th className={th}>{s.countSetup}</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => {
                  const n = enrolled(c.code);
                  const differs = c.students !== null && c.students !== n;
                  return (
                    <tr key={c.code} data-testid={`count-${c.code}`}>
                      <td className={td}>{c.code}</td>
                      <td className={td}>{c.buildingCode}</td>
                      <td className={`${td} ${differs ? "font-medium text-nvs-red" : ""}`}>
                        {n}
                        {differs && <span className="sr-only"> {s.countDiffers}</span>}
                      </td>
                      <td className={td}>{c.students ?? "-"}</td>
                      <td className={td}>
                        <Link href={`/${locale}/students/print/class?class=${encodeURIComponent(c.code)}`} className="underline">
                          {s.printClass}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            {buildings
              .filter((b) => b.hasBus && (!building || b.code === building))
              .map((b) => (
                <Link key={b.code} href={`/${locale}/students/print/bus?building=${b.code}`} className="rounded-full border border-nvs-blue px-4 py-2">
                  {s.printBus}: {b.name}
                </Link>
              ))}
          </div>
        </LeafCard>
      </main>
    </AppShell>
  );
}

export default function StudentsPage(props: PageProps<"/[lang]/students">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <StudentsContent {...props} />
    </Suspense>
  );
}
