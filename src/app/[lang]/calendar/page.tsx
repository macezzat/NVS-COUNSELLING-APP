import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { CalendarEntry, newMeetingButton } from "@/components/meetings/CalendarEntry";
import { ahead, meetingTitle, span, stampLong, statusText } from "@/components/meetings/text";
import { PageLoading } from "@/components/PageLoading";
import { noBreak } from "@/components/print/Both";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { shiftWeek, weekStart } from "@/lib/lessons/follow-up";
import { loadMeetings, loadMyCalendar, type CalendarRow, type MeetingRow } from "@/lib/meetings/load";
import { nextDate, schoolDay } from "@/lib/meetings/rules";
import { createClient } from "@/lib/supabase/server";
import { removeBusyTime, saveBusyTime } from "../meetings/actions";

/** One's own week: lessons, duties, meetings and times kept free. On a phone one day at a time. */
async function CalendarContent({ searchParams }: PageProps<"/[lang]/calendar">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const query = await searchParams;
  const [m, ar, weekdays] = [t.meetings, locale === "ar", t.year.weekdays];
  const setup = (await currentSetup())?.setup;
  const today = isoToday();
  const date = dateParam(query.date, today);
  const first = weekStart(date, setup?.year.weekendDays ?? []);
  const supabase = await createClient();
  const [rows, meetings] = await Promise.all([loadMyCalendar(supabase, first, nextDate(first, 6)), loadMeetings(supabase)]);
  const days = Array.from({ length: 7 }, (_, i) => nextDate(first, i)).map((d) => ({
    date: d,
    school: !!setup && schoolDay(d, setup),
    weekend: !!setup?.year.weekendDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()),
    holiday: setup?.calendar.find((c) => c.noSchool && c.from <= d && d <= c.to),
    rows: rows.filter((r) => stampDate(r.starts_at) === d),
  }));
  // The weekend is shown only when something is planned on it, or when it was asked for.
  const shown = days.filter((d) => !d.weekend || d.rows.length > 0 || d.date === date);
  const open = meetings.filter((x) => (x.status === "proposed" || x.status === "confirmed") && ahead(x.starts_at));
  const toAnswer = open.filter((x) => x.my_answer === "waiting");
  const waiting = open.filter((x) => x.status === "proposed" && x.my_answer !== "waiting" && x.my_answer !== "declined");
  const errors = m.errors as Record<string, string>;
  const list = (title: string, id: string, items: MeetingRow[], accent: boolean) =>
    items.length > 0 && (
      <LeafCard accent={accent}>
        <h2 className="font-medium">{title}</h2>
        <ul className="mt-2 space-y-2 text-sm" data-testid={id}>
          {items.map((x) => (
            <li key={x.id}>
              <Link href={`/${locale}/meetings/${x.id}`} className="font-medium underline" dir="auto">
                {meetingTitle(m, x)}
              </Link>
              <span className="block text-nvs-grey">
                {stampLong(x.starts_at, weekdays, ar)} · <bdi dir="ltr">{span(x.starts_at, x.ends_at)}</bdi>
                {accent && x.reply_due_at && <> · {fill(m.answerBy, { date: noBreak(stampDate(x.reply_due_at)), time: stamp(x.reply_due_at) })}</>}
                {!accent && (x.runs ? <> · {fill(m.waitingN, { n: x.waiting })}</> : <> · {statusText(m, x)}</>)}
              </span>
            </li>
          ))}
        </ul>
      </LeafCard>
    );
  const entries = (items: CalendarRow[]) => {
    const tasks = items.filter((r) => r.kind === "duty");
    const order = (r: CalendarRow) => (r.kind === "duty_day" || r.kind === "absence" ? 0 : Date.parse(r.starts_at));
    return (
      <>
        {items
          .filter((r) => r.kind !== "duty")
          .sort((a, b) => order(a) - order(b))
          .map((r, i) => (
            <CalendarEntry
              key={`${r.kind}${r.ref ?? r.title_en}${r.starts_at}${i}`}
              {...{ m, r, ar, locale }}
              remove={
                r.kind === "own" && (
                  <form action={removeBusyTime} className="mt-1">
                    <input type="hidden" name="lang" value={locale} />
                    <input type="hidden" name="id" value={r.ref ?? ""} />
                    <input type="hidden" name="date" value={stampDate(r.starts_at)} />
                    <button type="submit" className="text-xs underline">
                      {m.remove}
                    </button>
                  </form>
                )
              }
            />
          ))}
        {tasks.length > 0 && (
          <details className="text-sm" data-testid="duty-tasks">
            <summary className="cursor-pointer text-nvs-grey">{fill(m.dutyTasks, { n: tasks.length })}</summary>
            <div className="mt-2 space-y-2">
              {tasks.map((r, i) => (
                <CalendarEntry key={i} {...{ m, r, ar, locale }} />
              ))}
            </div>
          </details>
        )}
      </>
    );
  };

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-medium">{m.calendarTitle}</h1>
            <p className="mt-1 text-sm text-nvs-grey">{m.calendarIntro}</p>
          </div>
          <Link href={`/${locale}/meetings/new`} className={newMeetingButton}>
            {m.newMeeting}
          </Link>
        </div>
        <Flash ok={query.saved ? m.saved : null} error={typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null} />
        {list(m.toAnswer, "to-answer", toAnswer, true)}
        {list(m.waitingOthers, "waiting-others", waiting, false)}

        <nav className="flex flex-wrap items-center gap-2 text-sm">
          <Link className={buttonLight} href={`/${locale}/calendar?date=${shiftWeek(first, -1)}`}>
            {m.previous}
          </Link>
          <Link className={buttonLight} href={`/${locale}/calendar`}>
            {m.thisWeek}
          </Link>
          <Link className={buttonLight} href={`/${locale}/calendar?date=${shiftWeek(first, 1)}`}>
            {m.next}
          </Link>
        </nav>
        {/* Phones: the days of the week to choose from. */}
        <nav className="flex gap-1 md:hidden" data-testid="day-picker">
          {shown.map((d) => (
            <Link
              key={d.date}
              href={`/${locale}/calendar?date=${d.date}`}
              aria-current={d.date === date ? "date" : undefined}
              aria-label={`${weekdays[new Date(`${d.date}T00:00:00Z`).getUTCDay()]} ${d.date}`}
              className={`min-w-0 flex-1 rounded-lg border px-1 py-2 text-center text-xs ${d.date === date ? "border-nvs-blue bg-nvs-blue text-white" : "border-nvs-line bg-white"}`}
            >
              <span className="block truncate">{ar ? weekdays[new Date(`${d.date}T00:00:00Z`).getUTCDay()] : weekdays[new Date(`${d.date}T00:00:00Z`).getUTCDay()].slice(0, 3)}</span>
              <span className="block text-base font-medium">{Number(d.date.slice(8))}</span>
              <span aria-hidden className={`mx-auto mt-1 block h-1.5 w-1.5 rounded-full ${d.rows.some((r) => r.kind === "meeting") ? "bg-nvs-red" : "bg-transparent"}`} />
            </Link>
          ))}
        </nav>
        <div className="gap-3 md:grid" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }} data-testid="week">
          {shown.map((d) => (
            <section key={d.date} className={`space-y-2 ${d.date === date ? "" : "hidden md:block"}`} data-testid={`day-${d.date}`}>
              <h2 className={`border-b-2 pb-1 text-sm font-medium ${d.date === today ? "border-nvs-red" : "border-nvs-line"}`}>
                {weekdays[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}
                <bdi className="block text-xs font-normal text-nvs-grey">{d.date}</bdi>
              </h2>
              {d.holiday ? (
                <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm">{(ar && d.holiday.nameAr) || d.holiday.nameEn}</p>
              ) : (
                !d.school && !d.rows.length && <p className="text-sm text-nvs-grey">{m.noSchool}</p>
              )}
              {entries(d.rows)}
              {d.school && !d.rows.length && <p className="text-sm text-nvs-grey">{m.noEntries}</p>}
            </section>
          ))}
        </div>

        <details className="rounded-leaf border border-nvs-line bg-white p-5 text-sm" data-testid="keep-free">
          <summary className="cursor-pointer font-medium">{m.keepFree}</summary>
          <form action={saveBusyTime} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="lang" value={locale} />
            <label className="flex flex-col gap-1">
              {m.date}
              <input type="date" name="date" required min={today} defaultValue={date < today ? today : date} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              {m.from}
              <input type="time" name="from" required className={input} />
            </label>
            <label className="flex flex-col gap-1">
              {m.to}
              <input type="time" name="to" required className={input} />
            </label>
            <label className="flex min-w-52 flex-1 flex-col gap-1">
              {m.ownNote}
              <input name="note" maxLength={200} className={input} />
            </label>
            <button type="submit" className={button}>
              {m.save}
            </button>
            <p className="w-full text-nvs-grey">{m.keepFreeNote}</p>
          </form>
        </details>
        <p className="text-sm">
          <a href={`/api/calendar?lang=${locale}`} className="underline" data-testid="ics">
            {m.ics}
          </a>
          <span className="block text-nvs-grey">{m.icsNote}</span>
        </p>
      </main>
    </AppShell>
  );
}

export default function CalendarPage(props: PageProps<"/[lang]/calendar">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CalendarContent {...props} />
    </Suspense>
  );
}
