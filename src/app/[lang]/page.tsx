import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requireUser } from "@/lib/auth/session";

async function HomeContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-5xl p-6">
        <h1 className="text-2xl font-medium">{t.app.name}</h1>
        <p className="mt-1 text-nvs-grey">{t.app.tagline}</p>

        <section className="mt-8">
          <h2 className="text-lg font-medium">{t.home.yourRoles}</h2>
          {user.roles.length === 0 ? (
            <p className="mt-2">{t.home.noRoles}</p>
          ) : (
            <ul className="mt-2 space-y-1" data-testid="my-roles">
              {user.roles.map((r) => (
                <li key={`${r.code}-${r.buildingCode}`}>
                  {locale === "ar" ? r.nameAr : r.nameEn}
                  {" · "}
                  {r.buildingCode ?? t.home.schoolWide}
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="mt-8 text-sm text-nvs-grey">{t.home.status}</p>
        <p className="text-sm text-nvs-grey">{t.home.nextStep}</p>
        <Link href={`/${locale}/print-preview`} className="mt-4 inline-block rounded-full border border-nvs-blue px-5 py-2">
          {t.nav.printPreview}
        </Link>
      </main>
    </>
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
