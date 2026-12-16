import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { clock, fill, slotLabel, splitTitle, STATE_CLASS } from "@/components/control/text";
import { caseTitle } from "@/components/followup/CaseLine";
import { checkPath, checkTitle } from "@/components/lessons/text";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess } from "@/lib/attendance/load";
import { buildingsFor, can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { LIVE_RULES } from "@/lib/control/definitions";
import { currentSetup, isoToday, loadControlDay } from "@/lib/control/load";
import { schoolMinutes } from "@/lib/time/school-date";
import { confirmTask } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function TodayContent({ searchParams }: PageProps<"/[lang]/today">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const c = t.control;
  const current = await currentSetup();
  const allowed = buildingsFor(user, "building.read");
  const codes = (current?.setup.buildings ?? []).map((b) => b.code).filter((code) => allowed === "all" || allowed.includes(code));
  const today = isoToday();
  const date = typeof params.date === "string" && DATE.test(params.date) ? params.date : today;
  const code = typeof params.building === "string" && codes.includes(params.building) ? params.building : codes[0];
  const errors = c.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const ar = locale === "ar";

  const [day] = current && code ? await loadControlDay(current.setup, date, [code]) : [];
  const canConfirm = date === today && !!code && can(user, "building.write", { buildingCode: code });
  const now = schoolMinutes();

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">{c.todayTitle}</h1>
            <p className="mt-1 text-sm text-nvs-grey">{c.todayIntro}</p>
            <SignNote className="mt-1" />
          </div>
          {code && (
            <Link href={`/${locale}/today/print?building=${code}&date=${date}`} className="rounded-full bg-nvs-blue px-5 py-2 text-white">
              {c.print}
            </Link>
          )}
        </div>
        {params.saved && (
          <p role="status" data-testid="flash" className="mt-3">
            {c.saved}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="form-error" className="mt-3 rounded-lg border border-nvs-red p-3">
            {error}
          </p>
        )}

        {!current ? (
          <LeafCard className="mt-6">{c.noYear}</LeafCard>
        ) : !code ? (
          <LeafCard className="mt-6">{c.noBuilding}</LeafCard>
        ) : (
          <>
            <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
              {codes.length > 1 && (
                <label className="flex flex-col text-sm">
                  {c.building}
                  <select name="building" defaultValue={code} className="rounded-lg border border-nvs-line bg-white px-3 py-2">
                    {codes.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {codes.length <= 1 && <input type="hidden" name="building" value={code} />}
              <label className="flex flex-col text-sm">
                {c.date}
                <input type="date" name="date" defaultValue={date} max={today} className="rounded-lg border border-nvs-line bg-white px-3 py-2" />
              </label>
              <button type="submit" className="rounded-full border border-nvs-blue px-4 py-2 text-sm">
                {c.show}
              </button>
            </form>

            <h2 className="mt-5 text-lg font-medium" dir="ltr">
              <bdi>{day?.building.name}</bdi> · <bdi>{date}</bdi>
            </h2>
            {day?.absence && (
              <p className="mt-2 rounded-lg border border-nvs-line bg-white p-3 text-sm" data-testid="absence">
                {fill(c.absent, { reason: day.absence.reason })}{" "}
                {day.absence.coverAssignedAt
                  ? fill(c.coveredBy, { time: new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "Asia/Bahrain" }).format(new Date(day.absence.coverAssignedAt)) })
                  : c.noCover}
              </p>
            )}

            {!day?.items.length ? (
              <LeafCard className="mt-4">{c.noDay}</LeafCard>
            ) : (
              <ol className="mt-4 space-y-2" data-testid="timeline">
                {day.items.map((item) => {
                  const [name, details] = item.check ? [t.lessons.checkTitle, ""] : item.case ? [t.nav.followup, ""] : splitTitle(ar ? item.titleAr : item.titleEn);
                  const slot = slotLabel(item, current.setup, ar);
                  const id = `task-${item.taskNo}${item.slot ? `-${item.slot}` : ""}`;
                  const past = item.state === "due" && date === today && now > item.dueMinutes;
                  return (
                    <li
                      key={`${item.taskNo}|${item.slot}`}
                      data-testid={id}
                      className={`rounded-leaf border bg-white p-4 ${item.kind === "coming" ? "border-dashed border-nvs-line opacity-70" : past ? "border-nvs-red" : "border-nvs-line"}`}
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        <span className="w-14 shrink-0 font-medium" dir="ltr">
                          {clock(item.startMinutes)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">
                            {item.taskNo}. {name}
                            {slot && <span className="ms-2 text-sm text-nvs-grey">{slot}</span>}
                          </p>
                          {item.check ? (
                            <p className="mt-1 text-sm">
                              {ar ? item.check.nameAr : item.check.nameEn}: {checkTitle(t.lessons, item.check)}
                            </p>
                          ) : item.case ? (
                            <p className="mt-1 text-sm">
                              {ar ? item.case.nameAr : item.case.nameEn}: {caseTitle(t.followup, item.case)}
                            </p>
                          ) : details && <p className="mt-1 line-clamp-2 text-sm text-nvs-grey">{details}</p>}
                          {item.kind !== "coming" && (
                            <p className="mt-1 text-xs text-nvs-grey">
                              {fill(c.deadline, { time: clock(item.dueMinutes) })}
                              {item.doneMinutes !== null && <> · {fill(c.confirmedAt, { time: clock(item.doneMinutes) })}</>}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          {item.state ? (
                            <span data-testid="state" className={`rounded-full px-3 py-1 text-xs font-medium ${STATE_CLASS[item.state]}`}>
                              {c.states[item.state]}
                            </span>
                          ) : (
                            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs">{fill(c.coming, { step: item.step ?? "" })}</span>
                          )}
                          {item.check && can(user, "lessons.read", { buildingCode: code }) && (
                            <Link href={checkPath(locale, code, date)} className="rounded-full border border-nvs-blue px-4 py-1.5 text-sm">
                              {c.openChecks}
                            </Link>
                          )}
                          {item.case && (
                            <Link href={`/${locale}/followup/${item.case.id}`} className="rounded-full border border-nvs-blue px-4 py-1.5 text-sm">
                              {c.openCase}
                            </Link>
                          )}
                          {item.kind === "live" && LIVE_RULES[item.taskNo]?.record === "calls" && can(user, "contacts.read", { buildingCode: code }) && (
                            <Link href={`/${locale}/calls?building=${code}&date=${date}`} className="rounded-full border border-nvs-blue px-4 py-1.5 text-sm">
                              {c.openCalls}
                            </Link>
                          )}
                          {item.kind === "live" && ["bus", "registers"].includes(LIVE_RULES[item.taskNo]?.record ?? "") && attendanceAccess(user).sees(code) && (
                            <Link href={`/${locale}/attendance?building=${code}&date=${date}`} className="rounded-full border border-nvs-blue px-4 py-1.5 text-sm">
                              {c.openRecord}
                            </Link>
                          )}
                          {canConfirm && item.kind === "live" && !LIVE_RULES[item.taskNo]?.record && item.state === "due" && (
                            <form action={confirmTask}>
                              <input type="hidden" name="lang" value={locale} />
                              <input type="hidden" name="building" value={code} />
                              <input type="hidden" name="task" value={item.taskNo} />
                              <input type="hidden" name="slot" value={item.slot} />
                              <button type="submit" className="rounded-full bg-nvs-blue px-4 py-1.5 text-sm text-white">
                                {c.confirm}
                              </button>
                            </form>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </main>
    </AppShell>
  );
}

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function TodayPage(props: PageProps<"/[lang]/today">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TodayContent {...props} />
    </Suspense>
  );
}
