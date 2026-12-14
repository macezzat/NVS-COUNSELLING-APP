import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";

async function HomeContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const name = locale === "ar" && user.nameAr ? user.nameAr : user.nameEn;
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-5xl p-6">
        <p className="text-xs font-medium uppercase tracking-[0.3em] text-nvs-red">{t.app.name}</p>
        <h1 className="mt-1 text-2xl font-medium">
          {t.home.welcome}, {name}
        </h1>

        <section className="mt-6">
          <h2 className="text-lg font-medium">{t.home.yourRoles}</h2>
          {user.roles.length === 0 ? (
            <LeafCard className="mt-3">{t.home.noRoles}</LeafCard>
          ) : (
            <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="my-roles">
              {user.roles.map((r) => (
                <li key={`${r.code}-${r.buildingCode}`}>
                  <LeafCard>
                    {locale === "ar" ? r.nameAr : r.nameEn}
                    {" · "}
                    <span className="text-nvs-grey">{r.buildingCode ?? t.home.schoolWide}</span>
                  </LeafCard>
                </li>
              ))}
            </ul>
          )}
        </section>

        <LeafCard className="mt-8" accent>
          <p className="text-sm">{t.home.status}</p>
          <p className="text-sm text-nvs-grey">{t.home.nextStep}</p>
        </LeafCard>
      </main>
    </AppShell>
  );
}

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function Home() {
  return (
    <Suspense fallback={<PageLoading />}>
      <HomeContent />
    </Suspense>
  );
}
