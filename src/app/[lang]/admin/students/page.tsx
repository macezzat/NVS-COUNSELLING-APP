import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { formatMessage } from "@/lib/setup/diff";
import { diffStudents, hasStudentChanges, type StudentDiff } from "@/lib/students/diff";
import { loadRoutes, loadYearStudents } from "@/lib/students/load";
import type { Issue, StudentImport } from "@/lib/students/types";
import { createClient } from "@/lib/supabase/server";
import { applyStudents, uploadStudents } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const button = "rounded-full bg-nvs-blue px-5 py-2 text-white";
const linkButton = "inline-block rounded-full border border-nvs-blue px-4 py-2 text-sm";
const th = "border border-nvs-blue bg-nvs-blue p-1.5 text-start font-medium text-white";
const td = "border border-nvs-line p-1.5 align-top";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function StudentImportContent({ searchParams }: PageProps<"/[lang]/admin/students">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const actor = await requirePermission(locale, "students.manage");
  const params = await searchParams;
  const s = t.students;
  const errors = s.importErrors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const supabase = await createClient();
  const batchId = typeof params.batch === "string" && UUID.test(params.batch) ? params.batch : null;

  const [{ data: recent }, { data: batch }] = await Promise.all([
    supabase.from("student_import_batches").select("id, created_at, file_name, status, has_errors").order("created_at", { ascending: false }).limit(10),
    batchId ? supabase.from("student_import_batches").select("*").eq("id", batchId).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const data = (batch?.data ?? null) as StudentImport | null;
  const issues = (batch?.issues ?? []) as unknown as Issue[];
  let diff: StudentDiff | null = null;
  if (current && data && batch?.status === "preview") {
    const [students, routes] = await Promise.all([loadYearStudents(supabase, current.yearId, current.setup), loadRoutes(supabase, current.yearId)]);
    diff = diffStudents(new Map(students.map((x) => [x.no, x])), routes, data);
  }
  const summary = (batch?.summary ?? null) as Record<string, number> | null;
  const issueText = s.issueText as Record<string, string>;
  const fields = s.fields as Record<string, string>;
  const lang = <input type="hidden" name="lang" value={locale} />;
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bahrain" }).format(new Date(iso));
  const list = (testId: string, title: string, items: string[]) =>
    items.length === 0 ? null : (
      <details className="mt-2" data-testid={testId}>
        <summary className="cursor-pointer">
          {title}: {items.length}
        </summary>
        <ul className="mt-1 list-disc ps-6 text-xs" dir="ltr">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </details>
    );

  return (
    <AppShell user={actor}>
      <main className="mx-auto max-w-5xl p-6">
        <h1 className="text-2xl font-medium">{s.importTitle}</h1>
        <p className="mt-1 text-nvs-grey">{s.importIntro}</p>
        {params.applied && (
          <p role="status" data-testid="flash" className="mt-3">
            {s.applied}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="form-error" className="mt-3 rounded-lg border border-nvs-red p-3">
            {error}
          </p>
        )}
        {!current ? (
          <LeafCard className="mt-6">{s.noYear}</LeafCard>
        ) : (
          <>
            <LeafCard className="mt-6">
              <h2 className="font-medium">{s.downloadTitle}</h2>
              <div className="mt-3 flex flex-wrap gap-3">
                <a href={`/api/students/workbook?kind=blank&lang=${locale}`} className={linkButton} data-testid="download-blank">
                  {s.downloadBlank}
                </a>
                <a href={`/api/students/workbook?kind=current&lang=${locale}`} className={linkButton} data-testid="download-current">
                  {s.downloadCurrent}
                </a>
              </div>
              <p className="mt-3 text-sm text-nvs-grey">{s.downloadNote}</p>
            </LeafCard>

            <LeafCard className="mt-6">
              <h2 className="font-medium">{s.uploadTitle}</h2>
              <form action={uploadStudents} className="mt-3 flex flex-wrap items-end gap-3">
                {lang}
                <label className="flex flex-col gap-1 text-sm">
                  {s.file}
                  <input
                    type="file"
                    name="file"
                    required
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="rounded-lg border border-nvs-line bg-white px-3 py-2"
                  />
                </label>
                <button type="submit" className={button}>
                  {s.upload}
                </button>
              </form>
            </LeafCard>
          </>
        )}

        {batch && (
          <LeafCard className="mt-6" accent={batch.has_errors}>
            <div data-testid="batch">
              <h2 className="text-lg font-medium">{s.batchTitle}</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-nvs-grey">{s.fileName}</dt>
                <dd dir="ltr" className="text-start">
                  {batch.file_name}
                </dd>
                <dt className="text-nvs-grey">{s.status}</dt>
                <dd data-testid="batch-status">{batch.status === "applied" ? s.statusApplied : s.statusPreview}</dd>
              </dl>

              {batch.has_errors ? (
                <p className="mt-4 rounded-lg border border-nvs-red p-3" data-testid="has-errors">
                  {s.hasErrors}
                </p>
              ) : batch.status === "preview" ? (
                <p className="mt-4 rounded-lg border border-nvs-line p-3">{s.readyToApply}</p>
              ) : null}

              {data && (
                <ul className="mt-4 flex flex-wrap gap-2 text-sm" data-testid="counts">
                  <li className="rounded-full bg-gray-100 px-3 py-1">
                    {s.countStudents}: {data.students.length}
                  </li>
                  <li className="rounded-full bg-gray-100 px-3 py-1">
                    {s.countRoutes}: {data.routes.length}
                  </li>
                </ul>
              )}

              {diff && (
                <section className="mt-5 text-sm" data-testid="diff">
                  <h3 className="font-medium">{s.changes}</h3>
                  {!hasStudentChanges(diff) && <p className="mt-2" data-testid="no-changes">{s.noChanges}</p>}
                  {list("diff-added", s.added, diff.added)}
                  {list(
                    "diff-changed",
                    s.changed,
                    diff.changed.map((c) => `${c.no} ${c.name}: ${c.fields.map((f) => fields[f] ?? f).join(", ")}`),
                  )}
                  {list("diff-left", s.leaving, diff.left)}
                  {list("diff-missing", s.missing, diff.missing)}
                  {list("diff-routes-added", s.routesAdded, diff.routes.added)}
                  {list("diff-routes-changed", s.routesChanged, diff.routes.changed)}
                  {list("diff-routes-removed", s.routesRemoved, diff.routes.removed)}
                  <p className="mt-2 text-nvs-grey" data-testid="diff-unchanged">
                    {s.unchanged}: {diff.unchanged}
                  </p>
                </section>
              )}

              {summary && (
                <ul className="mt-5 flex flex-wrap gap-2 text-sm" data-testid="summary">
                  {(["added", "students", "routes"] as const).map((k) => (
                    <li key={k} className="rounded-full bg-gray-100 px-3 py-1">
                      {s.summary[k]}: {summary[k] ?? 0}
                    </li>
                  ))}
                </ul>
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
                        <th className={th}>{s.sheet}</th>
                        <th className={th}>{s.row}</th>
                        <th className={th}>{s.message}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {issues.map((i, n) => (
                        <tr key={n} data-testid={`issue-${i.level}`}>
                          <td className={`${td} ${i.level === "error" ? "font-medium text-nvs-red" : ""}`}>{i.level === "error" ? s.error : s.warning}</td>
                          <td className={td} dir="ltr">
                            {i.sheet || "-"}
                          </td>
                          <td className={td}>{i.row ?? "-"}</td>
                          <td className={td}>{formatMessage(issueText[i.code] ?? i.code, i.params)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {batch.status === "preview" && !batch.has_errors && (
                <form action={applyStudents} className="mt-6 space-y-3">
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
                  <Link href={`/${locale}/admin/students?batch=${r.id}`} className="underline" dir="ltr">
                    {r.file_name}
                  </Link>
                  <span className="text-nvs-grey">
                    {r.has_errors ? s.error : r.status === "applied" ? s.statusApplied : s.statusPreview} · {when(r.created_at)}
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

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function StudentImportPage(props: PageProps<"/[lang]/admin/students">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <StudentImportContent {...props} />
    </Suspense>
  );
}
