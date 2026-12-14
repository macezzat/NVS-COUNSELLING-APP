import type { Metadata } from "next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/noto-kufi-arabic/400.css";
import "@fontsource/noto-kufi-arabic/600.css";
import "../globals.css";
import { dirOf, locales } from "@/i18n/locales";
import { getLocale } from "@/i18n/dictionaries";

export const metadata: Metadata = {
  title: "NVS Student Counselling Office",
  icons: { icon: "/brand/app-icon.png" },
};

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={dirOf(locale)}>
      {/* Each page wraps its per-user content in its own Suspense boundary (see PageLoading). */}
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
