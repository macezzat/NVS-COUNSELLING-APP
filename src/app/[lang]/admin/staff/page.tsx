import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";
import { addStaff, assignRole, endRole, setActive } from "./actions";
import { SignNote } from "@/components/signature/Signed";

const input = "rounded-lg border border-nvs-line bg-white px-3 py-2";
const button = "rounded-full bg-nvs-blue px-4 py-2 text-white";
const smallButton = "rounded-full border border-nvs-blue px-3 py-1 text-xs";

async function StaffPageContent({
  searchParams,
}: PageProps<"/[lang]/admin/staff">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const actor = await requirePermission(locale, "staff.manage");
  const params = await searchParams;
  const errors = t.staff.errors as Record<string, string>;
  const error =
    typeof params.error === "string"
      ? (errors[params.error] ?? errors.invalid)
      : null;

  const today = schoolToday().toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data: year } = await supabase.from("academic_years").select("id, name").eq("is_current", true).maybeSingle();
  const [{ data: roleRows }, { data: staffRows }] = await Promise.all([
    supabase.from("roles").select("code, name_en, name_ar").order("code"),
    supabase
      .from("staff")
      .select("id, email, name_en, name_ar, active, role_assignments(id, role_code, building_code, academic_year_id, ends_on, roles(name_en, name_ar))")
      .order("name_en")
      .order("role_code", { referencedTable: "role_assignments" }),
  ]);
  const roles = (roleRows ?? []).map((r) => ({ code: r.code, nameEn: r.name_en, nameAr: r.name_ar }));
  // Roles of the current year that have not ended.
  const staff = (staffRows ?? []).map((s) => ({
    id: s.id,
    email: s.email,
    name: s.name_en,
    nameAr: s.name_ar,
    active: s.active,
    roleAssignments: s.role_assignments
      .filter((a) => a.academic_year_id === year?.id && (a.ends_on === null || a.ends_on >= today))
      .map((a) => ({
        id: a.id,
        buildingCode: a.building_code,
        role: { nameEn: a.roles?.name_en ?? a.role_code, nameAr: a.roles?.name_ar ?? a.role_code },
      })),
  }));
  const roleName = (r: { nameEn: string; nameAr: string }) =>
    locale === "ar" ? r.nameAr : r.nameEn;
  const lang = <input type="hidden" name="lang" value={locale} />;

  return (
    <AppShell user={actor}>
      <main className="mx-auto max-w-5xl p-6">
        <h1 className="text-2xl font-medium">{t.staff.title}</h1>
        <p className="mt-1 text-nvs-grey">{t.staff.intro}</p>
        <SignNote className="mt-1" />
        {params.saved && (
          <p role="status" data-testid="flash" className="mt-3">
            {t.staff.saved}
          </p>
        )}
        {error && (
          <p
            role="alert"
            data-testid="form-error"
            className="mt-3 rounded-lg border border-nvs-red p-3"
          >
            {error}
          </p>
        )}
        {!year && (
          <p className="mt-3 rounded-lg border border-nvs-line p-3">
            {t.staff.noYear}
          </p>
        )}

        <section className="mt-6 rounded-leaf border border-nvs-line bg-white p-5">
          <h2 className="font-medium">{t.staff.addTitle}</h2>
          <form action={addStaff} className="mt-3 grid gap-3 sm:grid-cols-4">
            {lang}
            <input
              name="email"
              type="email"
              required
              placeholder={t.staff.email}
              aria-label={t.staff.email}
              className={input}
              dir="ltr"
            />
            <input
              name="nameEn"
              required
              placeholder={t.staff.nameEn}
              aria-label={t.staff.nameEn}
              className={input}
              dir="ltr"
            />
            <input
              name="nameAr"
              placeholder={t.staff.nameAr}
              aria-label={t.staff.nameAr}
              className={input}
              dir="rtl"
            />
            <button type="submit" className={button}>
              {t.staff.add}
            </button>
          </form>
        </section>

        <ul className="mt-6 space-y-3">
          {staff.map((s) => (
            <li
              key={s.id}
              className="rounded-leaf border border-nvs-line bg-white p-5"
              data-testid={`staff-${s.email}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {s.name}
                    {s.nameAr && <span className="ar ms-2">{s.nameAr}</span>}
                  </p>
                  <p className="text-sm text-nvs-grey" dir="ltr">
                    {s.email}
                  </p>
                </div>
                <form action={setActive} className="flex items-center gap-2">
                  {lang}
                  <input type="hidden" name="userId" value={s.id} />
                  <input
                    type="hidden"
                    name="active"
                    value={s.active ? "false" : "true"}
                  />
                  <span
                    className={s.active ? "text-sm" : "text-sm text-nvs-red"}
                  >
                    {s.active ? t.staff.active : t.staff.inactive}
                  </span>
                  <button type="submit" className={smallButton}>
                    {s.active ? t.staff.deactivate : t.staff.reactivate}
                  </button>
                </form>
              </div>

              <ul className="mt-3 flex flex-wrap gap-2">
                {s.roleAssignments.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1 text-sm"
                  >
                    {roleName(a.role)} · {a.buildingCode ?? t.home.schoolWide}
                    <form action={endRole}>
                      {lang}
                      <input type="hidden" name="assignmentId" value={a.id} />
                      <button type="submit" className="text-xs underline">
                        {t.staff.end}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>

              {year && (
                <form
                  action={assignRole}
                  className="mt-3 flex flex-wrap items-center gap-2"
                >
                  {lang}
                  <input type="hidden" name="userId" value={s.id} />
                  <select
                    name="roleCode"
                    aria-label={t.staff.role}
                    className={input}
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      {t.staff.role}
                    </option>
                    {roles.map((r) => (
                      <option key={r.code} value={r.code}>
                        {roleName(r)}
                      </option>
                    ))}
                  </select>
                  <input
                    name="buildingCode"
                    placeholder={t.staff.building}
                    aria-label={t.staff.building}
                    className={input}
                    dir="ltr"
                  />
                  <button type="submit" className={smallButton}>
                    {t.staff.assign}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </main>
    </AppShell>
  );
}

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function StaffPage(props: PageProps<"/[lang]/admin/staff">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <StaffPageContent {...props} />
    </Suspense>
  );
}
