import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { stamp, stampDate } from "@/components/attendance/text";
import { clock, fill, slotLabel, splitTitle } from "@/components/control/text";
import { caseTitle } from "@/components/followup/CaseLine";
import { needsAnswer, noticePath, noticeText } from "@/components/duty/text";
import { checkPath, checkTitle } from "@/components/lessons/text";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess, openClasses } from "@/lib/attendance/load";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, myAlerts } from "@/lib/control/load";
import { openCalls } from "@/lib/followup/load";
import { openNotices } from "@/lib/lessons/follow-up-load";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { acknowledgeAlert } from "../today/actions";
import { acknowledgeNotice } from "../warnings/actions";
import { SignNote } from "@/components/signature/Signed";

/** My open alerts today, then notices about lessons until they are acknowledged. Opening the page records a view of each (Control Engine rule 3). */
async function AlertsContent({ searchParams }: PageProps<"/[lang]/alerts">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const params = await searchParams;
  const c = t.control;
  const ar = locale === "ar";
  const [alerts, notices] = await Promise.all([myAlerts(user), openNotices(user)]);
  if (notices.some((n) => !n.seen_at)) await (await createClient()).rpc("see_notices", {});
  const unseen = alerts.filter((a) => !a.viewedAt).map((a) => a.key);
  if (unseen.length) {
    const supabase = await createClient();
    await supabase.rpc("log_alert_views", { p_keys: unseen });
  }
  const setup = (await currentSetup())?.setup;
  // The attendance alert lists each class not completed yet (matrix task 22).
  const open = await openClasses([...new Set(alerts.filter((a) => a.taskNo === 22 && !a.item.check).map((a) => a.buildingCode))].filter((b) => attendanceAccess(user).sees(b)));
  // The call alert lists each student still to call (task 23).
  const calls = await openCalls([...new Set(alerts.filter((a) => a.taskNo === 23).map((a) => a.buildingCode))].filter((b) => can(user, "contacts.read", { buildingCode: b })));
  // A student nobody can find comes before every reminder.
  const urgent = (a: (typeof alerts)[number]) => Number(a.item.check?.kind === "missing");
  const sorted = [...alerts].sort((a, b) => Number(!!a.acknowledgedAt) - Number(!!b.acknowledgedAt) || urgent(b) - urgent(a) || b.level - a.level || a.atMinutes - b.atMinutes);

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{c.alertsTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{c.alertsIntro}</p>
        <SignNote className="mt-1" />
        {params.error && (
          <p role="alert" data-testid="form-error" className="mt-3 rounded-lg border border-nvs-red p-3">
            {c.errors.invalid}
          </p>
        )}
        {notices.length > 0 && sorted.length > 0 && <h2 className="mt-6 text-lg font-medium">{t.duty.alertsToday}</h2>}
        {!sorted.length ? (
          !notices.length && (
            <LeafCard className="mt-6">
              <p data-testid="no-alerts">{c.noAlerts}</p>
            </LeafCard>
          )
        ) : (
          <ul className="mt-3 space-y-3" data-testid="alerts">
            {sorted.map((a) => {
              const name = a.item.check ? t.lessons.checkTitle : a.item.case ? t.nav.followup : splitTitle(ar ? a.item.titleAr : a.item.titleEn)[0];
              const slot = setup ? slotLabel(a.item, setup, ar) : "";
              const [href, link] = a.item.check
                ? [checkPath(locale, a.buildingCode, a.key.slice(0, 10)), c.openChecks]
                : a.item.case
                  ? [`/${locale}/followup/${a.item.case.id}`, c.openCase]
                  : a.taskNo === 23
                    ? [`/${locale}/calls?building=${a.buildingCode}`, c.openCalls]
                    : [`/${locale}/today?building=${a.buildingCode}`, c.view];
              return (
                <li key={a.key} data-testid={a.item.check ? `alert-check-L${a.level}` : `alert-${a.taskNo}-L${a.level}`}>
                  <LeafCard accent={!a.acknowledgedAt && a.level > 1}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium uppercase tracking-[0.2em] text-nvs-red">
                          {c.levels[String(a.level) as keyof typeof c.levels]} · {a.buildingCode}
                        </p>
                        <p className="mt-1 font-medium">
                          {a.taskNo}. {name}
                          {slot && <span className="ms-2 text-sm text-nvs-grey">{slot}</span>}
                        </p>
                        <p className="mt-1 text-sm text-nvs-grey">
                          {c.states[a.item.state ?? "due"]} · {fill(c.since, { time: clock(a.atMinutes) })} ·{" "}
                          <Link className="underline" href={href}>
                            {link}
                          </Link>
                        </p>
                        {a.item.case && (
                          <p className="mt-1 text-sm" data-testid="alert-case">
                            {ar ? a.item.case.nameAr : a.item.case.nameEn}: {caseTitle(t.followup, a.item.case)}
                          </p>
                        )}
                        {a.item.check && (
                          <p className="mt-1 text-sm" data-testid="alert-check">
                            {ar ? a.item.check.nameAr : a.item.check.nameEn}: {checkTitle(t.lessons, a.item.check)}
                          </p>
                        )}
                        {a.taskNo === 23 && !!calls.get(a.buildingCode)?.length && (
                          <p className="mt-1 text-sm" data-testid="to-call">
                            {c.toCall}: {calls.get(a.buildingCode)!.map((x) => `${ar ? x.nameAr : x.nameEn} (${x.classCode})`).join(ar ? "، " : ", ")}
                          </p>
                        )}
                        {a.taskNo === 22 && !a.item.check && open.get(a.buildingCode) && (
                          <p className="mt-1 text-sm" data-testid="open-classes">
                            {t.attendance.notCompleted}: <bdi>{open.get(a.buildingCode)!.join(", ")}</bdi>
                          </p>
                        )}
                      </div>
                      {a.acknowledgedAt ? (
                        <span className="text-sm text-nvs-grey" data-testid="acknowledged">
                          {fill(c.acknowledgedAt, { time: stamp(a.acknowledgedAt) })}
                        </span>
                      ) : (
                        <form action={acknowledgeAlert}>
                          <input type="hidden" name="lang" value={locale} />
                          <input type="hidden" name="key" value={a.key} />
                          <button type="submit" className="rounded-full bg-nvs-blue px-4 py-1.5 text-sm text-white">
                            {c.acknowledge}
                          </button>
                        </form>
                      )}
                    </div>
                  </LeafCard>
                </li>
              );
            })}
          </ul>
        )}
        {notices.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-medium">{t.duty.noticesTitle}</h2>
            <ul className="mt-3 space-y-3" data-testid="notices">
              {notices.map((n) => (
                <li key={n.id} data-testid={`notice-${n.kind}`}>
                  <LeafCard accent={needsAnswer(n)}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p>{noticeText(t.duty, n, ar)}</p>
                        <p className="mt-1 text-sm text-nvs-grey">
                          <bdi>{stampDate(n.created_at)}</bdi> ·{" "}
                          <Link className="underline" href={noticePath(locale, n)}>
                            {t.duty.openList}
                          </Link>
                        </p>
                      </div>
                      {/* An escalation about oneself or a meeting request is closed by answering on its own page. */}
                      {!needsAnswer(n) && <form action={acknowledgeNotice}>
                        <input type="hidden" name="lang" value={locale} />
                        <input type="hidden" name="id" value={n.id} />
                        <button type="submit" className="rounded-full bg-nvs-blue px-4 py-1.5 text-sm text-white">
                          {c.acknowledge}
                        </button>
                      </form>}
                    </div>
                  </LeafCard>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </AppShell>
  );
}

export default function AlertsPage(props: PageProps<"/[lang]/alerts">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AlertsContent {...props} />
    </Suspense>
  );
}
