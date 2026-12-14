/**
 * Bell event times. Times are never typed into code: they come from the Annual Setup
 * Workbook (sheet Bell Schedules) as event codes per schedule, and tasks are placed at
 * "event code + offset in minutes" (sheet Routine - Supervisors).
 */

export type Schedule = "A" | "B";
/** Building schedule from sheet Buildings: A = Grades 1-5, B = Grades 6-12, A+B = both. */
export type BuildingSchedule = Schedule | "A+B";

/** Event code -> time ("HH:MM" or "HH:MM:SS") per schedule; a schedule may lack an event (e.g. P7_START in A). */
export type BellTable = Record<string, Partial<Record<Schedule, string>>>;

export class UnknownBellEventError extends Error {
  constructor(code: string) {
    super(`Unknown bell event code: ${code}`);
    this.name = "UnknownBellEventError";
  }
}

export function schedulesOf(building: BuildingSchedule): Schedule[] {
  return building === "A+B" ? ["A", "B"] : [building];
}

/** "07:15" or "07:15:00" -> minutes after midnight. */
export function parseClock(value: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) throw new Error(`Invalid clock time: ${value}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Invalid clock time: ${value}`);
  return h * 60 + min;
}

/** Minutes after midnight -> "HH:MM". */
export function formatClock(minutes: number): string {
  if (minutes < 0 || minutes >= 24 * 60) throw new Error(`Time out of day range: ${minutes}`);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Time of an event plus offset for one schedule, in minutes after midnight.
 * Returns null when the event does not exist in that schedule.
 * Throws for a code that is not in the table at all (a setup error, not a schedule gap).
 */
export function eventTime(
  table: BellTable,
  code: string,
  schedule: Schedule,
  offsetMinutes = 0,
): number | null {
  const row = table[code];
  if (!row) throw new UnknownBellEventError(code);
  const clock = row[schedule];
  if (clock === undefined || clock === "") return null;
  return parseClock(clock) + offsetMinutes;
}

/**
 * Times of an event plus offset for a building. A+B buildings (Building 6) get one
 * time per schedule; events missing from a schedule are left out.
 */
export function buildingEventTimes(
  table: BellTable,
  code: string,
  building: BuildingSchedule,
  offsetMinutes = 0,
): { schedule: Schedule; minutes: number }[] {
  return schedulesOf(building).flatMap((schedule) => {
    const minutes = eventTime(table, code, schedule, offsetMinutes);
    return minutes === null ? [] : [{ schedule, minutes }];
  });
}
