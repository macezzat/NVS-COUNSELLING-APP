import Image from "next/image";
import Link from "next/link";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { otherLocale } from "@/i18n/locales";
import { signOut } from "@/lib/auth/actions";
import { can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { LanguageSwitch } from "./LanguageSwitch";

/** Header for signed-in pages: logo, navigation, user name, language switch, sign out. */
export async function AppHeader({ user }: { user: CurrentUser }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const name = locale === "ar" && user.nameAr ? user.nameAr : user.nameEn;
  return (
    <header className="no-print border-b border-nvs-line">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 p-4">
        <Link href={`/${locale}`}>
          <Image src="/brand/logo-horizontal.png" alt={t.app.school} width={180} height={50} priority />
        </Link>
        <nav className="flex flex-wrap items-center gap-3 text-sm">
          <Link href={`/${locale}`}>{t.nav.home}</Link>
          {can(user, "staff.manage") && <Link href={`/${locale}/admin/staff`}>{t.nav.staff}</Link>}
          <span className="font-medium" data-testid="user-name">
            {name}
          </span>
          <LanguageSwitch label={t.nav.switchLanguage} target={otherLocale(locale)} />
          <form action={signOut}>
            <input type="hidden" name="lang" value={locale} />
            <button type="submit" className="rounded-full bg-nvs-blue px-4 py-1 text-white">
              {t.nav.signOut}
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
