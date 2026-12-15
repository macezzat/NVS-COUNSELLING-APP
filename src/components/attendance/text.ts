import { SCHOOL_TIME_ZONE, schoolToday } from "@/lib/time/school-date";

/** Bahrain clock time of a database timestamp, "07:58". */
export const stamp = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: SCHOOL_TIME_ZONE }).format(new Date(iso));

/** Bahrain calendar date of a database timestamp. */
export const stampDate = (iso: string) => schoolToday(new Date(iso)).toISOString().slice(0, 10);

export const percent = (v: number | null) => (v === null ? "-" : `${(v * 100).toFixed(1)}%`);

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A date typed in the address, or the fallback when it is not a real date. */
export function dateParam(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !DATE.test(value)) return fallback;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : fallback;
}

export const STATUS_CLASS: Record<string, string> = {
  present: "bg-white text-nvs-blue border border-nvs-line",
  absent: "bg-nvs-red text-white",
  excused: "bg-gray-200 text-gray-700",
  late: "bg-amber-100 text-amber-900",
  left_early: "bg-amber-100 text-amber-900",
};

export const button = "rounded-full bg-nvs-blue px-5 py-2 text-sm text-white";
export const buttonLight = "rounded-full border border-nvs-blue px-4 py-2 text-sm";
export const input = "rounded-lg border border-nvs-line bg-white px-3 py-2 text-sm";
