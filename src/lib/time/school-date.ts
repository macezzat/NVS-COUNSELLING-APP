/** The school's time zone. Calendar dates (role start/end, school days) are Bahrain dates. */
export const SCHOOL_TIME_ZONE = "Asia/Bahrain";

/** Bahrain calendar date of `now`, as a Date at UTC midnight (compare as YYYY-MM-DD with database dates). */
export function schoolToday(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // yyyy-mm-dd
  return new Date(`${parts}T00:00:00Z`);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Minutes after midnight in Bahrain for `now` (bell times are Bahrain clock times). */
export function schoolMinutes(now: Date = new Date()): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: SCHOOL_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(now)
    .split(":")
    .map(Number);
  return h * 60 + m;
}
