import type { DayItem } from "@/lib/control/engine";
import type { YearSetup } from "@/lib/setup/types";
import { formatClock } from "@/lib/time/bell";

/** "Heading: details" in the matrix wording; the part before the first colon is the short name. */
export function splitTitle(title: string): [string, string] {
  const i = title.indexOf(": ");
  return i > 0 ? [title.slice(0, i), title.slice(i + 2)] : [title, ""];
}

/** The bell event a routine item belongs to, e.g. "Period 1 ends (A)". */
export function slotLabel(item: Pick<DayItem, "slot" | "case" | "check">, setup: Pick<YearSetup, "bells">, ar: boolean): string {
  if (!item.slot) return "";
  if (item.case) return `${item.case.studentNo} (${item.case.classCode})`;
  if (item.check) return `${item.check.studentNo} (${item.check.classCode})`;
  const [code, schedule] = item.slot.split(":");
  const bell = setup.bells.find((b) => b.code === code);
  const name = bell ? (ar && bell.nameAr ? bell.nameAr : bell.nameEn) : code;
  return schedule ? `${name} (${schedule})` : name;
}

export const clock = (minutes: number) => (Number.isFinite(minutes) ? formatClock(minutes) : "");

/** Dates written year-month-day keep that order inside Arabic text (Unicode left-to-right isolate). */
export const isolateDates = (text: string) => text.replace(/\d{4}[-\u2011]\d{2}[-\u2011]\d{2}/g, "\u2066$&\u2069");

export const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (all, k: string) => (k in values ? isolateDates(String(values[k])) : all));

export const STATE_CLASS: Record<string, string> = {
  due: "bg-white text-nvs-blue border border-nvs-blue",
  done_on_time: "bg-nvs-blue text-white",
  done_late: "bg-amber-100 text-amber-900",
  missed: "bg-nvs-red text-white",
  excused: "bg-gray-200 text-gray-700",
};
