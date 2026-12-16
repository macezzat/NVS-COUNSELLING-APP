import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash, MarkOption, StatusPill } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input, stamp, stampDate } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess, eventFor, loadProgress, loadRegisterDay } from "@/lib/attendance/load";
import { countStatuses, STATUSES } from "@/lib/attendance/rules";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadRoutes } from "@/lib/students/load";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { saveBusCheck } from "./actions";
import { SignNote } from "@/components/signature/Signed";

async function AttendanceContent({ searchParams }: PageProps<"/[lang]/attendance">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const s = t.attendance;
  const statuses = s.statuses as Record<string, string>;
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const access = attendanceAccess(user);
  const buildings = (current?.setup.buildings ?? []).filter((b) => access.sees(b.code));
  const building = buildings.find((b) => b.code === params.building) ?? buildings[0];
  const today = isoToday();
  const date = dateParam(params.date, today);
  const ar = locale === "ar";
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.title}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{s.intro}</p>
        <Flash ok={params.saved ? s.saved : null} error={error} />
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{s.noYear}</LeafCard>);
  if (!building) return shell(<LeafCard className="mt-6">{s.noBuilding}</LeafCard>);

  const filter = (
    <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
      {buildings.length > 1 ? (
        <label className="flex flex-col text-sm">
          {s.building}
          <select name="building" defaultValue={building.code} className={input}>
            {buildings.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="building" value={building.code} />
      )}
      <label className="flex flex-col text-sm">
        {s.date}
        <input type="date" name="date" defaultValue={date} max={today} className={input} />
      </label>
      <button type="submit" className={buttonLight}>
        {s.show}
      </button>
    </form>
  );
  if (date > today || !isTeachingDay(date, current.setup)) {
    return shell(
      <>
        {filter}
        <LeafCard className="mt-4">{date > today ? s.future : s.noDay}</LeafCard>
      </>,
    );
  }

  const supabase = await createClient();
  const classes = current.setup.classes.filter((c) => c.buildingCode === building.code);
  const [day, progress, routes] = await Promise.all([
    loadRegisterDay(supabase, current.yearId, classes.map((c) => c.code), date),
    loadProgress(supabase, date),
    loadRoutes(supabase, current.yearId),
  ]);
  const status = progress.find((p) => p.building_code === building.code);
  const opens = eventFor(current.setup, "ASM_END", building.schedule);
  const isToday = date === today;
  const notOpen = isToday && opens !== null && schoolMinutes() < opens;
  const busStudents = day.students.filter((x) => x.bus);
  const routeOf = (code: string | null) => (routes.some((r) => r.code === code) ? code : "");
  const groups = [...routes.map((r) => ({ key: r.code, label: `${r.code} ${ar ? r.nameAr : r.nameEn}` })), { key: "", label: "" }]
    .map((r) => ({ ...r, students: busStudents.filter((x) => routeOf(x.routeCode) === r.key) }))
    .filter((r) => r.students.length > 0);
  const busOpen = isToday && !notOpen && !status?.bus_completed_at && access.takes(building.code);
  const time = (code: string) => clock(eventFor(current.setup, code, building.schedule) ?? NaN);

  return shell(
    <>
      {filter}
      <h2 className="mt-5 text-lg font-medium" dir="ltr">
        <bdi>{building.name}</bdi> · <bdi>{date}</bdi>
      </h2>
      {notOpen && (
        <p className="mt-3 rounded-lg border border-nvs-line bg-white p-3 text-sm" data-testid="not-open">
          {fill(s.notOpen, { time: clock(opens) })}
        </p>
      )}

      <LeafCard className="mt-4">
        <h3 className="font-medium">{s.busTitle}</h3>
        {busStudents.length === 0 ? (
          <p className="mt-2 text-sm text-nvs-grey" data-testid="bus-none">
            {s.busNone}
          </p>
        ) : (
          <div data-testid="bus-section">
            {isToday && <p className="mt-1 text-sm text-nvs-grey">{fill(s.busNote, { time: time("BUS_ROSTER") })}</p>}
            <p className="mt-2 text-sm font-medium" data-testid="bus-state">
              {status?.bus_completed_at ? fill(s.busDoneAt, { time: stamp(status.bus_completed_at) }) : s.busNotDone}{" "}
              {status?.bus_completed_at &&
                (status.bus_confirmed_at ? fill(s.busConfirmedAt, { time: stamp(status.bus_confirmed_at) }) : s.busNotConfirmed)}
            </p>
            <form action={saveBusCheck}>
              <input type="hidden" name="lang" value={locale} />
              <input type="hidden" name="building" value={building.code} />
              {groups.map((g) => (
                <div key={g.key} className="mt-4">
                  <h4 className="text-sm font-medium text-nvs-grey">{g.label}</h4>
                  <ul className="mt-1 divide-y divide-nvs-line">
                    {g.students.map((x) => {
                      const entry = day.entries.get(x.id);
                      const editable = busOpen && (!entry || entry.status === "present" || entry.status === "absent");
                      return (
                        <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-testid={`bus-${x.no}`}>
                          <span className="min-w-0">
                            {ar ? x.nameAr : x.nameEn} <span className="text-sm text-nvs-grey">{x.classCode}</span>
                          </span>
                          {editable ? (
                            <span className="flex gap-2" role="radiogroup" aria-label={ar ? x.nameAr : x.nameEn}>
                              <input type="hidden" name={`o_${x.id}`} value={entry?.status ?? ""} />
                              <MarkOption name={`s_${x.id}`} value="present" label={statuses.present} checked={entry?.status !== "absent"} />
                              <MarkOption name={`s_${x.id}`} value="absent" label={statuses.absent} checked={entry?.status === "absent"} />
                            </span>
                          ) : (
                            entry && <StatusPill status={entry.status} label={statuses[entry.status]} time={entry.arrivedAt} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {busOpen && (
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="submit" name="intent" value="complete" className={button}>
                    {s.busComplete}
                  </button>
                  <button type="submit" name="intent" value="save" className={buttonLight}>
                    {s.save}
                  </button>
                </div>
              )}
              <SignNote className="mt-2" />
            </form>
            {isToday && status?.bus_completed_at && access.takes(building.code) && <p className="mt-3 text-sm text-nvs-grey">{s.busCorrect}</p>}
          </div>
        )}
      </LeafCard>

      <h3 className="mt-6 font-medium">{s.classesTitle}</h3>
      {isToday && <p className="mt-1 text-sm text-nvs-grey">{fill(s.classesNote, { time: time("ATT_DEADLINE") })}</p>}
      <ul className="mt-3 space-y-2">
        {classes.map((c) => {
          const students = day.students.filter((x) => x.classCode === c.code);
          const register = day.registers.get(c.code);
          const marks = students.flatMap((x) => day.entries.get(x.id) ?? []);
          const counts = countStatuses(students.length, marks);
          const done = register?.completedAt;
          const state = !students.length
            ? s.noStudents
            : done
              ? stampDate(done) === date
                ? fill(s.completedAt, { time: stamp(done) })
                : fill(s.completedLater, { date: stampDate(done) })
              : register
                ? s.inProgress
                : s.notStarted;
          return (
            <li key={c.code} data-testid={`class-${c.code}`} className={`rounded-leaf border bg-white p-4 ${done || !students.length ? "border-nvs-line" : "border-nvs-blue"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    <bdi>{c.code}</bdi>
                  </p>
                  <p className="text-sm text-nvs-grey" data-testid="class-state">
                    {state}
                  </p>
                  {marks.length > 0 && (
                    <p className="mt-1 text-sm">
                      {STATUSES.filter((k) => counts[k] > 0 && (done || k !== "present"))
                        .map((k) => `${statuses[k]}: ${counts[k]}`)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                {students.length > 0 && (
                  <Link href={`/${locale}/attendance/${c.code}?date=${date}`} className={done ? buttonLight : button}>
                    {s.open}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>,
  );
}

export default function AttendancePage(props: PageProps<"/[lang]/attendance">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AttendanceContent {...props} />
    </Suspense>
  );
}
