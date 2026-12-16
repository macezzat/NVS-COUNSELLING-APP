import Link from "next/link";
import { Suspense } from "react";
import { buttonLight, dateParam, stamp } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { countedLessons, shiftWeek, weekEnd, weekStart } from "@/lib/lessons/follow-up";
import { dutyAccess, loadMissed, loadWarnings, missLimit, type MissedRow } from "@/lib/lessons/follow-up-load";
import { createClient } from "@/lib/supabase/server";

/**
 * Lessons of a week that were not recorded in time, by department: a teacher sees their own, a head of
 * department their department, a vice principal their departments, a supervisor their building.
 */
async function MissedContent({ searchParams }: PageProps<"/[lang]/lessons/missed">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [d, s, ar] = [t.duty, t.lessons, locale === "ar"];
  const access = dutyAccess(user);
  const current = await currentSetup();
  if (!current || !access.missed) return <NoAccess user={user} text={current ? d.noAccess : s.noYear} />;

  const params = await searchParams;
  const { weekendDays } = current.setup.year;
  const thisWeek = weekStart(isoToday(), weekendDays);
  const asked = weekStart(dateParam(params.week, thisWeek), weekendDays);
  const week = asked > thisWeek ? thisWeek : asked;
  const supabase = await createClient();
  const [rows, warnings] = await Promise.all([
    loadMissed(supabase, week, weekEnd(week)),
    access.warnings ? loadWarnings(supabase).then((all) => all.filter((w) => w.week_start === week && !w.cancelled_at)) : [],
  ]);
  const limit = missLimit(current.setup);
  const departments = [...new Set(rows.map((r) => r.department_code))].sort();
  const departmentName = (code: string) => {
    const x = current.setup.departments.find((y) => y.code === code);
    return x ? (ar && x.nameAr ? x.nameAr : x.nameEn) : code;
  };
  const people = (list: MissedRow[]) => {
    const found = new Map<string, { name: string; lessons: { date: string; period: number; excused: boolean }[] }>();
    for (const r of list) {
      r.staff_ids.forEach((id, i) => {
        const p = found.get(id) ?? { name: ar && r.staff_ar[i] ? r.staff_ar[i] : r.staff_en[i], lessons: [] };
        p.lessons.push({ date: r.on_date, period: r.period, excused: r.excused[i] });
        found.set(id, p);
      });
    }
    return [...found].map(([id, p]) => ({ id, name: p.name, n: countedLessons(p.lessons) })).filter((p) => p.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  };
  // A teacher who works in two departments reaches the limit with all their lessons together.
  const totals = people(rows);
  const head = "border border-nvs-blue bg-nvs-blue p-2 text-start font-medium text-white";
  const cell = "border border-nvs-line p-2 align-top";

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{d.missedTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">
          {limit !== null && fill(d.missedIntro, { n: limit })} {d.listNote}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link className={buttonLight} href={`/${locale}/lessons/missed?week=${shiftWeek(week, -1)}`}>
            {d.previous}
          </Link>
          {week < thisWeek && (
            <Link className={buttonLight} href={`/${locale}/lessons/missed?week=${shiftWeek(week, 1)}`}>
              {d.next}
            </Link>
          )}
          {rows.length > 0 && (
            <Link className="text-sm underline" href={`/${locale}/lessons/missed/print?week=${week}`}>
              {d.printWeek}
            </Link>
          )}
        </div>
        <h2 className="mt-5 text-lg font-medium" data-testid="week">
          {fill(d.week, { from: week, to: weekEnd(week) })}
        </h2>
        {!rows.length && (
          <LeafCard className="mt-3">
            <p data-testid="none-missed">{d.noneWeek}</p>
          </LeafCard>
        )}
        {departments.map((code) => {
          const list = rows.filter((r) => r.department_code === code);
          const missed = list.filter((r) => r.kind === "missed").length;
          return (
            <section key={code} className="mt-6" data-testid={`department-${code}`}>
              <h3 className="font-medium">
                {departmentName(code)}{" "}
                <span className="text-sm font-normal text-nvs-grey">
                  {fill(d.lessonsN, { n: missed })}
                  {list.length > missed && ` · ${fill(d.uncoveredN, { n: list.length - missed })}`}
                </span>
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2 text-sm" data-testid="by-teacher">
                {people(list).map((p) => {
                  const total = totals.find((x) => x.id === p.id)?.n ?? p.n;
                  const warning = warnings.find((w) => w.staff_id === p.id);
                  return (
                    <li key={p.id} className={`rounded-full border bg-white px-4 py-1.5 ${limit !== null && total >= limit ? "border-nvs-red" : "border-nvs-line"}`}>
                      {p.name}: <span className="font-medium">{p.n}</span>
                      {warning && (
                        <Link className="ms-2 text-nvs-red underline" href={`/${locale}/warnings/${warning.id}`}>
                          {fill(d.level, { n: warning.level })}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse bg-white text-sm">
                  <thead>
                    <tr>
                      {[s.date, s.periodHead, s.class, s.subject, s.teacher, d.statusHead].map((h) => (
                        <th key={h} className={head}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id} data-testid="missed-row">
                        <td className={`${cell} whitespace-nowrap`}>
                          <bdi>{r.on_date}</bdi>
                        </td>
                        <td className={cell}>{r.period}</td>
                        <td className={cell}>
                          <bdi>{r.class_code}</bdi>
                          {r.group_code && ` (${r.group_code})`}
                        </td>
                        <td className={cell}>{ar && r.subject_ar ? r.subject_ar : r.subject_en}</td>
                        <td className={cell}>
                          {r.staff_en.length
                            ? r.staff_en.map((n, i) => (
                                <span key={n} className="block">
                                  {ar && r.staff_ar[i] ? r.staff_ar[i] : n}
                                  {r.excused[i] && <span className="text-nvs-grey"> ({d.excused})</span>}
                                </span>
                              ))
                            : s.noTeacher}
                        </td>
                        <td className={cell}>
                          {r.filled_at ? fill(d.filled, { time: stamp(r.filled_at), reason: r.late_reason ?? "" }) : r.kind === "uncovered" ? d.uncovered : d.notFilled}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </main>
    </AppShell>
  );
}

export default function MissedPage(props: PageProps<"/[lang]/lessons/missed">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <MissedContent {...props} />
    </Suspense>
  );
}
