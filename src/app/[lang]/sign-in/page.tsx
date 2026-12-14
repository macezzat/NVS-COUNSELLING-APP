import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { MicrosoftSignInButton } from "@/components/MicrosoftSignInButton";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { otherLocale } from "@/i18n/locales";
import { devSignIn } from "@/lib/auth/actions";
import { devLogin, microsoftEnabled } from "@/lib/auth/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";

async function SignInPageContent({ searchParams }: PageProps<"/[lang]/sign-in">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  if (await getCurrentUser()) redirect(`/${locale}`);

  const errorCode = (await searchParams).error;
  const errors = t.signIn.errors as Record<string, string>;
  const error = typeof errorCode === "string" ? (errors[errorCode] ?? errors.unknown) : null;

  const testUsers = devLogin
    ? await db.user.findMany({
        where: { active: true, accounts: { some: { providerId: "credential" } } },
        orderBy: { name: "asc" },
        select: { email: true, name: true, nameAr: true },
      })
    : [];

  return (
    <main className="mx-auto max-w-md p-6">
      <div className="flex items-center justify-between">
        <Image src="/brand/logo-horizontal.png" alt={t.app.school} width={200} height={55} priority />
        <LanguageSwitch label={t.nav.switchLanguage} target={otherLocale(locale)} />
      </div>
      <h1 className="mt-8 text-2xl font-medium">{t.signIn.title}</h1>
      <p className="mt-1 text-nvs-grey">{t.app.name}</p>
      <p className="mt-4">{t.signIn.intro}</p>

      {error && (
        <p role="alert" data-testid="form-error" className="mt-4 rounded-lg border border-nvs-red p-3">
          {error}
        </p>
      )}

      <div className="mt-6">
        {microsoftEnabled ? (
          <MicrosoftSignInButton label={t.signIn.microsoft} lang={locale} />
        ) : (
          <p className="text-sm text-nvs-grey">{t.signIn.microsoftNotSetUp}</p>
        )}
      </div>

      {devLogin && (
        <section className="mt-10 rounded-2xl border border-dashed border-nvs-grey p-4">
          <h2 className="font-medium">{t.signIn.devTitle}</h2>
          <p className="mt-1 text-sm text-nvs-grey">{t.signIn.devHint}</p>
          <ul className="mt-3 space-y-2">
            {testUsers.map((u) => (
              <li key={u.email}>
                <form action={devSignIn}>
                  <input type="hidden" name="lang" value={locale} />
                  <input type="hidden" name="email" value={u.email} />
                  <button type="submit" className="w-full rounded-full border border-nvs-blue px-4 py-2 text-start">
                    {t.signIn.devButton} {locale === "ar" && u.nameAr ? u.nameAr : u.name}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/** Static shell; the per-user content streams in (Next cache components, instant navigation). */
export default function SignInPage(props: PageProps<"/[lang]/sign-in">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignInPageContent {...props} />
    </Suspense>
  );
}
