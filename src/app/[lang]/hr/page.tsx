import Link from "next/link";
import { Suspense } from "react";
import { button, input } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName } from "@/components/duty/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { loadHrStaff } from "@/lib/hr/load";
import { createClient } from "@/lib/supabase/server";

/** Human Resources: every member of staff, active or not, with what is in their record now. */
async function HrContent({ searchParams }: PageProps<"/[lang]/hr">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [h, ar] = [t.hr, locale === "ar"];
  if (!can(user, "warnings.hr")) return <NoAccess user={user} text={h.notFound} />;
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const all = await loadHrStaff(await createClient());
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // Open cases first, then current escalations and late duties; the database already sorts active people by name.
  const weight = (r: (typeof all)[number]) => r.open_cases * 1000 + r.escalations * 10 + Math.min(r.late_duties, 9);
  const rows = all.filter((r) => words.every((w) => `${r.name_en} ${r.name_ar}`.toLowerCase().includes(w))).sort((a, b) => weight(b) - weight(a));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{h.title}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{h.intro}</p>
        <form className="mt-4 flex flex-wrap items-end gap-3" role="search">
          <label className="flex min-w-52 flex-1 flex-col gap-1 text-sm">
            {h.search}
            <input name="q" defaultValue={q} maxLength={80} className={input} data-testid="hr-search" />
          </label>
          <button type="submit" className={button}>
            {h.searchButton}
          </button>
        </form>
        {!rows.length ? (
          <LeafCard className="mt-5">
            <p>{h.none}</p>
          </LeafCard>
        ) : (
          <ul className="mt-5 space-y-2" data-testid="hr-staff">
            {rows.map((r) => (
              <li key={r.staff_id}>
                <LeafCard accent={r.open_cases > 0}>
                  <Link href={`/${locale}/hr/${r.staff_id}`} className="font-medium underline">
                    {personName(ar, r.name_en, r.name_ar)}
                  </Link>
                  {!r.active && <span className="text-sm text-nvs-grey"> · {h.inactive}</span>}
                  {r.posts_en && <p className="text-sm text-nvs-grey">{ar && r.posts_ar ? r.posts_ar : r.posts_en}</p>}
                  <p className="mt-1 text-sm">
                    {fill(h.summary, { e: r.escalations, l: r.late_duties, c: r.open_cases, a: r.archived })}
                    {r.top_level !== null && ` · ${fill(h.topLevel, { n: r.top_level })}`}
                  </p>
                </LeafCard>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}

export default function HrPage(props: PageProps<"/[lang]/hr">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <HrContent {...props} />
    </Suspense>
  );
}
