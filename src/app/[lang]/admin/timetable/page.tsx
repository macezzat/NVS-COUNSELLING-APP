import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, buttonLight, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadTimetable, teacherDirectory } from "@/lib/lessons/load";
import { formatMessage } from "@/lib/setup/diff";
import { createClient } from "@/lib/supabase/server";
import { dayName, diffTimetable, type TimetableDiff } from "@/lib/timetable/resolve";
import type { Issue, TimetableLesson } from "@/lib/timetable/types";
import { applyTimetable, uploadTimetable } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const th = "border border-nvs-blue bg-nvs-blue p-1.5 text-start font-medium text-white";
const td = "border border-nvs-line p-1.5 align-top";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function TimetableContent({ searchParams }: PageProps<"/[lang]/admin/timetable">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const actor = await requirePermission(locale, "timetable.manage");
  const params = await searchParams;
  const s = t.timetable;
  const errors = s.errors as Record<string, string>;
  const issueText = s.issueText as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const supabase = await createClient();
  const batchId = typeof params.batch === "string" && UUID.test(params.batch) ? params.batch : null;
  const today = isoToday();

  const [{ data: timetables }, { data: recent }, { data: batch }] = await Promise.all([
    current
      ? supabase.from("timetables").select("id, valid_from, source, file_name").eq("academic_year_id", current.yearId).order("valid_from", { ascending: false })
      : Promise.resolve({ data: null }),
    supabase.from("timetable_import_batches").select("id, created_at, file_name, status, has_errors").order("created_at", { ascending: false }).limit(10),
    batchId ? supabase.from("timetable_import_batches").select("*").eq("id", batchId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const inUse = timetables?.find((x) => x.valid_from <= today)?.id;
  const lessons = (batch?.data ?? null) as unknown as TimetableLesson[] | null;
  const issues = (batch?.issues ?? []) as unknown as Issue[];
  let diff: TimetableDiff | null = null;
  let names = new Map<string, string>();
  if (current && batch && lessons && batch.status === "preview") {
    const directory = await teacherDirectory(supabase);
    names = new Map(directory.map((x) => [x.email, x.name_en]));
    diff = diffTimetable(await loadTimetable(supabase, current.yearId, directory, batch.valid_from), lessons);
  }
  const line = (l: TimetableLesson) =>
    `${l.classCode} ${dayName(l.weekday)} ${l.period}${l.group ? ` (${l.group})` : ""}: ${l.subjectCode}, ${l.teachers.map((m) => names.get(m) ?? m).join(", ") || "-"}${l.room ? `, ${l.room}` : ""}`;
  const list = (testId: string, title: string, items: string[]) =>
    items.length === 0 ? null : (
      <details className="mt-2" data-testid={testId}>
        <summary className="cursor-pointer">
          {title}: {items.length}
        </summary>
        <ul className="mt-1 max-h-96 list-disc overflow-y-auto ps-6 text-xs" dir="ltr">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </details>
    );
  const lang = <input type="hidden" name="lang" value={locale} />;
  const first = current ? (today < current.setup.year.staffReturn ? current.setup.year.staffReturn : today) : today;

  return (
    <AppShell user={actor}>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.title}</h1>
        <p className="mt-1 text-nvs-grey">{s.intro}</p>
        <Flash ok={params.applied ? s.applied : null} error={error} />
        {!current ? (
          <LeafCard className="mt-6">{s.noYear}</LeafCard>
        ) : !current.setup.subjects.length ? (
          <LeafCard className="mt-6" accent>
            <p data-testid="no-subjects">{s.noSubjects}</p>
          </LeafCard>
        ) : (
          <>
            <LeafCard className="mt-6">
              <h2 className="font-medium">{s.current}</h2>
              {!timetables?.length ? (
                <p className="mt-2 text-sm" data-testid="no-timetables">
                  {s.none}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-nvs-line text-sm" data-testid="timetables">
                  {timetables.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                      <span className="font-medium">{fill(s.from, { date: x.valid_from })}</span>
                      <bdi className="text-nvs-grey">{x.file_name}</bdi>
                      {x.id === inUse && <span className="rounded-full bg-nvs-blue px-3 py-0.5 text-xs text-white">{s.inUse}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </LeafCard>

            <LeafCard className="mt-6">
              <h2 className="font-medium">{s.uploadTitle}</h2>
              <form action={uploadTimetable} className="mt-3 flex flex-wrap items-end gap-3">
                {lang}
                <label className="flex flex-col gap-1 text-sm">
                  {s.file}
                  <input type="file" name="file" required accept=".xml,.xlsx" className={`${input} max-w-full`} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {s.validFrom}
                  <input type="date" name="from" required defaultValue={first} min={current.setup.year.staffReturn} max={current.setup.year.lastDay} className={input} />
                </label>
                <button type="submit" className={button}>
                  {s.upload}
                </button>
              </form>
              <p className="mt-2 text-sm text-nvs-grey">{s.validFromNote}</p>
              <h3 className="mt-5 text-sm font-medium">{s.downloadTitle}</h3>
              <div className="mt-2 flex flex-wrap gap-3">
                <a href={`/api/timetable/workbook?kind=blank&lang=${locale}`} className={buttonLight} data-testid="download-blank">
                  {s.downloadBlank}
                </a>
                {inUse && (
                  <a href={`/api/timetable/workbook?kind=current&lang=${locale}`} className={buttonLight} data-testid="download-current">
                    {s.downloadCurrent}
                  </a>
                )}
              </div>
            </LeafCard>
          </>
        )}

        {batch && (
          <LeafCard className="mt-6" accent={batch.has_errors}>
            <div data-testid="batch">
              <h2 className="text-lg font-medium">{s.batchTitle}</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-nvs-grey">{s.fileName}</dt>
                <dd>
                  <bdi>{batch.file_name}</bdi>
                </dd>
                <dt className="text-nvs-grey">{s.kind}</dt>
                <dd data-testid="batch-source">{s.sources[batch.source as keyof typeof s.sources]}</dd>
                <dt className="text-nvs-grey">{s.validFrom}</dt>
                <dd>
                  <bdi>{batch.valid_from}</bdi>
                </dd>
                <dt className="text-nvs-grey">{s.status}</dt>
                <dd data-testid="batch-status">{batch.status === "applied" ? s.statusApplied : s.statusPreview}</dd>
                {lessons && (
                  <>
                    <dt className="text-nvs-grey">{s.lessonsRead}</dt>
                    <dd data-testid="batch-lessons">{lessons.length}</dd>
                  </>
                )}
              </dl>
              {batch.has_errors ? (
                <p className="mt-4 rounded-lg border border-nvs-red p-3" data-testid="has-errors">
                  {s.hasErrors}
                </p>
              ) : batch.status === "preview" ? (
                <p className="mt-4 rounded-lg border border-nvs-line p-3">{s.readyToApply}</p>
              ) : null}

              {diff && (
                <section className="mt-5 text-sm" data-testid="diff">
                  <h3 className="font-medium">{s.changes}</h3>
                  {list("diff-added", s.added, diff.added.map(line))}
                  {list("diff-changed", s.changed, diff.changed.map((c) => `${line(c.before)} -> ${line(c.after)}`))}
                  {list("diff-removed", s.removed, diff.removed.map(line))}
                  <p className="mt-2 text-nvs-grey">
                    {s.unchanged}: {diff.unchanged}
                  </p>
                </section>
              )}

              <h3 className="mt-5 font-medium">{s.issues}</h3>
              {issues.length === 0 ? (
                <p className="mt-2 text-sm">{s.noIssues}</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full border-collapse text-sm" data-testid="issues">
                    <thead>
                      <tr>
                        <th className={th}>{s.level}</th>
                        <th className={th}>{s.row}</th>
                        <th className={th}>{s.message}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {issues.map((i, n) => (
                        <tr key={n} data-testid={`issue-${i.level}`}>
                          <td className={`${td} ${i.level === "error" ? "font-medium text-nvs-red" : ""}`}>{i.level === "error" ? s.error : s.warning}</td>
                          <td className={td}>{i.row ?? "-"}</td>
                          <td className={td}>{formatMessage(issueText[i.code] ?? i.code, i.params)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {batch.status === "preview" && !batch.has_errors && (
                <form action={applyTimetable} className="mt-6 space-y-3">
                  {lang}
                  <input type="hidden" name="batch" value={batch.id} />
                  <p className="text-sm text-nvs-grey">{s.applyNote}</p>
                  <button type="submit" className={button}>
                    {s.apply}
                  </button>
                  <SignNote />
                </form>
              )}
            </div>
          </LeafCard>
        )}

        {!!recent?.length && (
          <LeafCard className="mt-6">
            <h2 className="font-medium">{s.recent}</h2>
            <ul className="mt-3 divide-y divide-nvs-line text-sm">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/${locale}/admin/timetable?batch=${r.id}`} className="underline" dir="ltr">
                    {r.file_name}
                  </Link>
                  <span className="text-nvs-grey">
                    {r.has_errors ? s.error : r.status === "applied" ? s.statusApplied : s.statusPreview} ·{" "}
                    <bdi>
                      {stampDate(r.created_at)} {stamp(r.created_at)}
                    </bdi>
                  </span>
                </li>
              ))}
            </ul>
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function TimetablePage(props: PageProps<"/[lang]/admin/timetable">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TimetableContent {...props} />
    </Suspense>
  );
}
