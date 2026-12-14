import Link from "next/link";
import { getDictionary, getLocale } from "@/i18n/dictionaries";

export default async function NotAuthorisedPage() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-medium">{t.notAuthorised.title}</h1>
      <p className="mt-3">{t.notAuthorised.body}</p>
      <Link href={`/${locale}`} className="mt-6 inline-block rounded-full bg-nvs-blue px-5 py-2 text-white">
        {t.notAuthorised.back}
      </Link>
    </main>
  );
}
