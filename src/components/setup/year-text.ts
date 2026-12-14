import type { ReactNode } from "react";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import type { Locale } from "@/i18n/locales";
import type { TableText } from "./YearTables";

/** Screen wording in one language; an Arabic name falls back to English when blank. */
export function screenText(locale: Locale): TableText {
  const d = locale === "ar" ? ar : en;
  return {
    h: (k) => d.year[k],
    item: (k) => d.year.items[k],
    name: (nameEn, nameAr): ReactNode => (locale === "ar" && nameAr ? nameAr : nameEn),
    weekdays: d.year.weekdays,
  };
}

/** Printed forms are bilingual whatever the screen language: English, then Arabic. */
export const printText = (bilingualName: (nameEn: string, nameAr: string) => ReactNode): TableText => ({
  h: (k) => `${en.year[k]} / ${ar.year[k]}`,
  item: (k) => `${en.year.items[k]} / ${ar.year.items[k]}`,
  name: bilingualName,
  weekdays: en.year.weekdays.map((d, i) => `${d} / ${ar.year.weekdays[i]}`),
});
