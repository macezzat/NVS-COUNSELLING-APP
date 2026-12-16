import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { isoToday } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";
import { assignCover, recordAbsence } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const input = "rounded-lg border border-nvs-line bg-white px-3 py-2";

/** Task 39: record a building supervisor's absence and assign the cover. */
async function CoverContent({ searchParams }: PageProps<"/[lang]/admin/cover">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "cover.manage");
  const params = await searchParams;
  const c = t.control;
  const errors = c.errors as Record<string, string>;
  const error = typeof params.error === "string" ? (errors[params.error] ?? errors.invalid) : null;
  const today = isoToday();
  const supabase = await createClient();
  const name = (s: { name_en: string; name_ar: string | null } | null) => (s ? (locale === "ar" && s.name_ar ? s.name_ar : s.name_en) : "");

  const [{ data: supervisors }, { data: staff }, { data: absences }] = await Promise.all([
    supabase
      .from("role_assignments")
      .select("staff_id, building_code, staff(name_en, name_ar), academic_years!inner(is_current)")
      .eq("academic_years.is_current", true)
      .eq("role_code", "BUILDING_SUPERVISOR")
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("building_code"),
    supabase.from("staff").select("id, name_en, name_ar").eq("active", true).order("name_en"),
    supabase
      .from("staff_absences")
      .select("id, staff_id, on_date, building_code, reason, cover_staff_id, cover_assigned_at")
      .gte("on_date", today)
      .order("on_date")
      .order("building_code"),
  ]);
  const staffName = (id: string | null) => name((staff ?? []).find((s) => s.id === id) ?? null);

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{c.coverTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{c.coverIntro}</p>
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

        <LeafCard className="mt-5">
          <form action={recordAbsence} className="grid gap-3 sm:grid-cols-2" data-testid="absence-form">
            <input type="hidden" name="lang" value={locale} />
            <label className="flex flex-col text-sm">
              {c.supervisor}
              <select name="supervisor" required className={input}>
                {(supervisors ?? []).map((s) => (
                  <option key={`${s.staff_id}|${s.building_code}`} value={`${s.staff_id}|${s.building_code}`}>
                    {s.building_code}: {name(s.staff)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col text-sm">
              {c.date}
              <input type="date" name="date" defaultValue={today} min={today} required className={input} />
            </label>
            <label className="flex flex-col text-sm sm:col-span-2">
              {c.reason}
              <input name="reason" required maxLength={300} className={input} />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-full bg-nvs-blue px-5 py-2 text-white">
                {c.record}
              </button>
            </div>
            <SignNote className="sm:col-span-2" />
          </form>
        </LeafCard>

        <h2 className="mt-6 text-lg font-medium">{c.absences}</h2>
        {!absences?.length ? (
          <p className="mt-2 text-sm" data-testid="no-absences">
            {c.noAbsences}
          </p>
        ) : (
          <ul className="mt-3 space-y-3" data-testid="absences">
            {absences.map((a) => (
              <li key={a.id} data-testid={`absence-${a.building_code}`}>
                <LeafCard accent={!a.cover_staff_id}>
                  <p className="font-medium">
                    <bdi dir="ltr">{a.on_date}</bdi> · {a.building_code} · {staffName(a.staff_id)}
                  </p>
                  <p className="mt-1 text-sm text-nvs-grey">{a.reason}</p>
                  {a.cover_staff_id ? (
                    <p className="mt-2 text-sm" data-testid="cover-name">
                      {c.cover}: {staffName(a.cover_staff_id)}
                    </p>
                  ) : (
                    <form action={assignCover} className="mt-3 flex flex-wrap items-end gap-3">
                      <input type="hidden" name="lang" value={locale} />
                      <input type="hidden" name="absence" value={a.id} />
                      <label className="flex flex-col text-sm">
                        {c.chooseCover}
                        <select name="cover" required className={input}>
                          {(staff ?? [])
                            .filter((s) => s.id !== a.staff_id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {name(s)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button type="submit" className="rounded-full bg-nvs-blue px-5 py-2 text-white">
                        {c.assign}
                      </button>
                      <SignNote className="w-full" />
                    </form>
                  )}
                </LeafCard>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}

export default function CoverPage(props: PageProps<"/[lang]/admin/cover">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CoverContent {...props} />
    </Suspense>
  );
}
