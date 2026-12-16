import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { loadRoster, onGateDuty } from "@/lib/attendance/load";
import { ALONE, LATE_REASONS } from "@/lib/attendance/rules";
import { buildingsFor } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { cancelLate, recordLate } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const MAX = 30;

async function LateContent({ searchParams }: PageProps<"/[lang]/late">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const s = t.late;
  const reasons = s.reasons as Record<string, string>;
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const savedId = typeof params.saved === "string" ? params.saved : null;
  const ar = locale === "ar";
  const [current, duty] = await Promise.all([currentSetup(), onGateDuty(user)]);
  const own = buildingsFor(user, "attendance.take");
  const today = isoToday();
  const shell = (content: ReactNode) => (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.title}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{s.intro}</p>
        {duty && (
          <p className="mt-2 text-sm font-medium" data-testid="on-duty">
            {s.onDuty}
          </p>
        )}
        <Flash ok={savedId ? s.saved : params.cancelled ? s.cancelled : null} error={error} />
        {savedId && (
          <Link href={`/${locale}/late/print?id=${savedId}`} className={`${button} mt-3 inline-block`}>
            {s.printSlip}
          </Link>
        )}
        {content}
      </main>
    </AppShell>
  );
  if (!current) return shell(<LeafCard className="mt-6">{s.errors.no_year}</LeafCard>);
  if (!duty && own !== "all" && own.length === 0) {
    return shell(
      <LeafCard className="mt-6">
        <p data-testid="not-allowed">{s.notAllowed}</p>
      </LeafCard>,
    );
  }
  if (!isTeachingDay(today, current.setup)) return shell(<LeafCard className="mt-6">{s.noDay}</LeafCard>);

  const supabase = await createClient();
  const classes = current.setup.classes.filter((c) => duty || own === "all" || own.includes(c.buildingCode)).map((c) => c.code);
  const roster = await loadRoster(supabase, current.yearId, classes, today);
  const name = (x: { nameEn: string; nameAr: string }) => (ar ? x.nameAr : x.nameEn);

  const { data: arrivals } = await supabase
    .from("late_arrivals")
    .select("id, student_id, arrived_at, reason_code, reason_text")
    .eq("academic_year_id", current.yearId)
    .eq("on_date", today)
    .is("cancelled_at", null)
    .order("arrived_at", { ascending: false });
  const late = (arrivals ?? []).flatMap((a) => {
    const student = roster.find((x) => x.id === a.student_id);
    return student ? [{ ...a, student }] : [];
  });

  const chosen = typeof params.student === "string" ? roster.find((x) => x.id === params.student) : undefined;
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const cls = typeof params.class === "string" && classes.includes(params.class) ? params.class : "";
  const found = q || cls
    ? roster.filter((x) => (!cls || x.classCode === cls) && (!q || `${x.no} ${x.nameEn} ${x.nameAr}`.toLowerCase().includes(q)))
    : [];
  const { data: guardians } = chosen ? await supabase.rpc("late_guardians", { p_student: chosen.id }) : { data: null };
  const relations = t.students.relations as Record<string, string>;

  return shell(
    <>
      {chosen ? (
        <LeafCard className="mt-5">
          <h2 className="font-medium">{s.recordTitle}</h2>
          <p className="mt-1" data-testid="chosen">
            {name(chosen)} · <bdi>{chosen.classCode}</bdi> · <bdi>{chosen.no}</bdi>
          </p>
          <form action={recordLate} className="mt-4 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="lang" value={locale} />
            <input type="hidden" name="student" value={chosen.id} />
            <label className="flex flex-col gap-1 text-sm">
              {s.time}
              <input type="time" name="time" required defaultValue={clock(schoolMinutes())} className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {s.reason}
              <select name="reason" required defaultValue="" className={input}>
                <option value="" disabled />
                {LATE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {reasons[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              {s.reasonText}
              <input type="text" name="reasonText" maxLength={300} className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {s.broughtBy}
              <select name="broughtBy" required defaultValue="" className={input}>
                <option value="" disabled />
                {(guardians ?? []).map((g) => (
                  <option key={g.guardian_no} value={g.name}>
                    {g.name} ({relations[g.relation] ?? g.relation})
                  </option>
                ))}
                <option value={ALONE}>{s.cameAlone}</option>
                <option value="OTHER_ADULT">{s.otherAdult}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {s.broughtByName}
              <input type="text" name="broughtByName" maxLength={120} className={input} />
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="parentInformed" className="size-5" />
              {s.parentInformed}
            </label>
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button type="submit" className={button}>
                {s.save}
              </button>
              <Link href={`/${locale}/late`} className={buttonLight}>
                {s.search}
              </Link>
            </div>
            <SignNote className="sm:col-span-2" />
          </form>
        </LeafCard>
      ) : (
        <LeafCard className="mt-5">
          <h2 className="font-medium">{s.search}</h2>
          <form method="get" className="mt-3 flex flex-wrap items-end gap-3">
            <input type="search" name="q" defaultValue={q} aria-label={s.searchPlaceholder} placeholder={s.searchPlaceholder} className={`${input} min-w-0 flex-1`} />
            <label className="flex flex-col text-sm">
              {s.class}
              <select name="class" defaultValue={cls} className={input}>
                <option value="">{s.allClasses}</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={button}>
              {s.find}
            </button>
          </form>
          {(q || cls) && found.length === 0 && <p className="mt-3 text-sm">{s.none}</p>}
          {found.length > 0 && (
            <ul className="mt-3 divide-y divide-nvs-line" data-testid="results">
              {found.slice(0, MAX).map((x) => {
                const already = late.find((a) => a.student.id === x.id);
                return (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {name(x)} · <bdi>{x.classCode}</bdi> · <bdi className="text-sm text-nvs-grey">{x.no}</bdi>
                    </span>
                    {already ? (
                      <span className="text-sm text-nvs-grey">{fill(t.attendance.lateAt, { time: already.arrived_at.slice(0, 5) })}</span>
                    ) : (
                      <Link href={`/${locale}/late?student=${x.id}`} className={buttonLight}>
                        {s.choose}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {found.length > MAX && <p className="mt-2 text-sm text-nvs-grey">{fill(s.more, { n: MAX })}</p>}
        </LeafCard>
      )}

      <h2 className="mt-6 font-medium">{s.todayTitle}</h2>
      {late.length === 0 ? (
        <p className="mt-2 text-sm">{s.todayNone}</p>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="late-today">
          {late.map((a) => (
            <li key={a.id} data-testid={`late-${a.student.no}`} className="rounded-leaf border border-nvs-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    <bdi dir="ltr">{a.arrived_at.slice(0, 5)}</bdi> · {name(a.student)} · <bdi>{a.student.classCode}</bdi>
                  </p>
                  <p className="text-sm text-nvs-grey">
                    {reasons[a.reason_code]}
                    {a.reason_text && `: ${a.reason_text}`}
                  </p>
                </div>
                <Link href={`/${locale}/late/print?id=${a.id}`} className={buttonLight}>
                  {s.printSlip}
                </Link>
              </div>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer underline">{s.cancel}</summary>
                <form action={cancelLate} className="mt-2 flex flex-wrap items-end gap-3">
                  <input type="hidden" name="lang" value={locale} />
                  <input type="hidden" name="id" value={a.id} />
                  <label className="flex flex-col gap-1">
                    {s.cancelReason}
                    <input type="text" name="reason" required maxLength={300} className={input} />
                  </label>
                  <button type="submit" className={buttonLight}>
                    {s.cancel}
                  </button>
                  <SignNote className="w-full" />
                </form>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>,
  );
}

export default function LatePage(props: PageProps<"/[lang]/late">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <LateContent {...props} />
    </Suspense>
  );
}
