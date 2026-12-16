import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { SECTIONS, type SetupDiff, diffSetup, formatMessage, hasChanges } from "@/lib/setup/diff";
import { loadYearSetup } from "@/lib/setup/load";
import type { Issue, YearSetup } from "@/lib/setup/types";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";
import { applyImport, makeCurrent, uploadWorkbook } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const button = "rounded-full bg-nvs-blue px-5 py-2 text-white";
const smallButton = "rounded-full border border-nvs-blue px-3 py-1 text-xs";
const th = "border border-nvs-blue bg-nvs-blue p-1.5 text-start font-medium text-white";
const td = "border border-nvs-line p-1.5 align-top";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function YearSetupContent({ searchParams }: PageProps<"/[lang]/admin/year-setup">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const actor = await requirePermission(locale, "setup.import");
  const params = await searchParams;
  const s = t.setup;
  const errors = s.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const today = schoolToday().toISOString().slice(0, 10);
  const supabase = await createClient();
  const batchId = typeof params.batch === "string" && UUID.test(params.batch) ? params.batch : null;

  const [{ data: years }, { data: recent }, { data: batch }] = await Promise.all([
    supabase.from("academic_years").select("*").order("first_day", { ascending: false }),
    supabase.from("import_batches").select("id, created_at, file_name, year_name, status, has_errors").order("created_at", { ascending: false }).limit(10),
    batchId
      ? supabase.from("import_batches").select("*").eq("id", batchId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const setup = (batch?.setup ?? null) as YearSetup | null;
  const issues = [...((batch?.issues ?? []) as unknown as Issue[])];
  let diff: SetupDiff | null = null;
  let blocked = false;
  if (setup && batch?.status === "preview") {
    const existing = (years ?? []).find((y) => y.name === setup.year.name);
    diff = diffSetup(existing ? await loadYearSetup(supabase, existing, today) : null, setup);
    // A class that still has students cannot be removed (app.class_keeps_students).
    if (existing && diff.classes.removed.length > 0) {
      const { data: withStudents } = await supabase.rpc("classes_with_students", { p_year: existing.id });
      for (const code of diff.classes.removed.filter((c) => (withStudents ?? []).includes(c))) {
        issues.unshift({ level: "error", sheet: "Classes", code: "class_has_students", params: { class: code } });
        blocked = true;
      }
    }
  }
  const summary = (batch?.summary ?? null) as Record<string, number | string> | null;
  const issueText = s.issueText as Record<string, string>;
  const lang = <input type="hidden" name="lang" value={locale} />;
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bahrain" }).format(new Date(iso));

  return (
    <AppShell user={actor}>
      <main className="mx-auto max-w-5xl p-6">
        <h1 className="text-2xl font-medium">{s.title}</h1>
        <p className="mt-1 text-nvs-grey">{s.intro}</p>
        <SignNote className="mt-1" />
        {(params.applied || params.current) && (
          <p role="status" data-testid="flash" className="mt-3">
            {params.applied ? s.applied : s.madeCurrent}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="form-error" className="mt-3 rounded-lg border border-nvs-red p-3">
            {error}
          </p>
        )}

        <LeafCard className="mt-6">
          <h2 className="font-medium">{s.uploadTitle}</h2>
          <form action={uploadWorkbook} className="mt-3 flex flex-wrap items-center gap-3">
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

        {batch && (
          <LeafCard className="mt-6" accent={batch.has_errors}>
            <div data-testid="batch">
              <h2 className="text-lg font-medium">{s.batchTitle}</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-nvs-grey">{s.fileName}</dt>
                <dd dir="ltr" className="text-start">{batch.file_name}</dd>
                {batch.year_name && (
                  <>
                    <dt className="text-nvs-grey">{t.year.title}</dt>
                    <dd dir="ltr" className="text-start">{batch.year_name}</dd>
                  </>
                )}
                <dt className="text-nvs-grey">{s.status}</dt>
                <dd data-testid="batch-status">{batch.status === "applied" ? s.statusApplied : s.statusPreview}</dd>
              </dl>

              {batch.has_errors || blocked ? (
                <p className="mt-4 rounded-lg border border-nvs-red p-3" data-testid="has-errors">{s.hasErrors}</p>
              ) : batch.status === "preview" ? (
                <p className="mt-4 rounded-lg border border-nvs-line p-3">{s.readyToApply}</p>
              ) : null}

              {setup && (
                <>
                  <h3 className="mt-5 font-medium">{s.counts}</h3>
                  <ul className="mt-2 flex flex-wrap gap-2 text-sm" data-testid="counts">
                    {SECTIONS.map((k) => (
                      <li key={k} className="rounded-full bg-gray-100 px-3 py-1">
                        {s.sections[k]}: {setup[k].length}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {diff && (
                <section className="mt-5" data-testid="diff">
                  <h3 className="font-medium">{s.changes}</h3>
                  {diff.newYear && <p className="mt-2 text-sm">{s.newYear}</p>}
                  {diff.yearFields.length > 0 && (
                    <p className="mt-2 text-sm">
                      {s.yearFields}:{" "}
                      {diff.yearFields.map((f) => (t.year.items as Record<string, string>)[f] ?? f).join(", ")}
                    </p>
                  )}
                  <table className="mt-2 w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={th}></th>
                        <th className={th}>{s.added}</th>
                        <th className={th}>{s.changed}</th>
                        <th className={th}>{s.removed}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SECTIONS.map((k) => {
                        const d = diff[k];
                        const list = (items: string[]) =>
                          items.length === 0 ? (
                            "0"
                          ) : (
                            <details>
                              <summary className="cursor-pointer">{items.length}</summary>
                              <ul className="mt-1 text-xs" dir="ltr">
                                {items.map((i) => (
                                  <li key={i}>{i}</li>
                                ))}
                              </ul>
                            </details>
                          );
                        return (
                          <tr key={k} data-testid={`diff-${k}`}>
                            <td className={td}>
                              {s.sections[k]}
                              {!hasChanges(d) && <span className="ms-2 text-xs text-nvs-grey">{s.noChange}</span>}
                            </td>
                            <td className={td}>{list(d.added)}</td>
                            <td className={td}>{list(d.changed)}</td>
                            <td className={td}>{list(d.removed)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
              )}

              {summary && (
                <ul className="mt-5 flex flex-wrap gap-2 text-sm" data-testid="summary">
                  {(["newStaff", "rolesAdded", "rolesEnded"] as const).map((k) => (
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
                          <td className={`${td} ${i.level === "error" ? "font-medium text-nvs-red" : ""}`}>
                            {i.level === "error" ? s.error : s.warning}
                          </td>
                          <td className={td} dir="ltr">{i.sheet || "-"}</td>
                          <td className={td}>{i.row ?? "-"}</td>
                          <td className={td}>{formatMessage(issueText[i.code] ?? i.code, i.params)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {batch.status === "preview" && !batch.has_errors && !blocked && (
                <form action={applyImport} className="mt-6 space-y-3">
                  {lang}
                  <input type="hidden" name="batch" value={batch.id} />
                  <p className="text-sm text-nvs-grey">{s.applyNote}</p>
                  <button type="submit" className={button}>
                    {s.apply}
                  </button>
                </form>
              )}
            </div>
          </LeafCard>
        )}

        <LeafCard className="mt-6">
          <h2 className="font-medium">{s.years}</h2>
          {!years?.length ? (
            <p className="mt-2 text-sm">{s.noYears}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm" data-testid="years">
                <thead>
                  <tr>
                    <th className={th}>{t.year.title}</th>
                    <th className={th}>{t.year.items.staffReturn}</th>
                    <th className={th}>{t.year.items.firstDay}</th>
                    <th className={th}>{t.year.items.lastDay}</th>
                    <th className={th}>{t.year.items.schoolDays}</th>
                    <th className={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {years.map((y) => (
                    <tr key={y.id} data-testid={`year-${y.name}`}>
                      <td className={td} dir="ltr">
                        {y.name}
                      </td>
                      <td className={td} dir="ltr">{y.staff_return}</td>
                      <td className={td} dir="ltr">{y.first_day}</td>
                      <td className={td} dir="ltr">{y.last_day}</td>
                      <td className={td}>{y.school_days ?? "-"}</td>
                      <td className={td}>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/${locale}/year?year=${y.id}`} className="text-sm underline">
                            {s.view}
                          </Link>
                          {y.is_current ? (
                            <span className="rounded-full bg-nvs-blue px-3 py-1 text-xs text-white" data-testid="current-badge">
                              {s.current}
                            </span>
                          ) : (
                            <form action={makeCurrent}>
                              {lang}
                              <input type="hidden" name="year" value={y.id} />
                              <button type="submit" className={smallButton}>
                                {s.makeCurrent}
                              </button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LeafCard>

        {!!recent?.length && (
          <LeafCard className="mt-6">
            <h2 className="font-medium">{s.recent}</h2>
            <ul className="mt-3 divide-y divide-nvs-line text-sm">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/${locale}/admin/year-setup?batch=${r.id}`} className="underline" dir="ltr">
                    {r.file_name}
                  </Link>
                  <span className="text-nvs-grey">
                    {r.year_name ?? "-"} · {r.has_errors ? s.error : r.status === "applied" ? s.statusApplied : s.statusPreview} ·{" "}
                    {when(r.created_at)}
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
export default function YearSetupPage(props: PageProps<"/[lang]/admin/year-setup">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <YearSetupContent {...props} />
    </Suspense>
  );
}
