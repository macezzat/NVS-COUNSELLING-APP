import { eventTime, type BellTable, type Schedule } from "@/lib/time/bell";
import type { Issue, RawLesson, TimetableContext, TimetableLesson, TimetableParse } from "./types";

/**
 * Matches the names in a timetable file with the year's classes, subjects and teachers, and checks
 * the result. Pure. The database stores the returned lessons as they are.
 */

/** "Mr. Ali  Hasan" and "mr ali hasan" are the same name. */
export const nameKey = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/[.,'’`_]/g, " ").replace(/\s+/g, " ").trim();

/** "Grade 5 A", "G5A", "5-A" and "5A" are the same class. */
export const classKey = (value: string) =>
  value.normalize("NFKC").toUpperCase().replace(/^(GRADE|GR|G)\.?\s*(?=\d)/, "").replace(/[^A-Z0-9؀-ۿ]/g, "");

/** A group's short code: capital letters, digits and dashes (it is part of links and keys). */
export const groupCode = (value: string) =>
  value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9؀-ۿ]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

/** Periods with a start and an end time in a bell schedule. */
export function periodsOf(bells: BellTable, schedule: Schedule): number[] {
  return Object.keys(bells)
    .flatMap((code) => {
      const m = /^P(\d{1,2})_START$/.exec(code);
      if (!m || !bells[`P${m[1]}_END`]) return [];
      return eventTime(bells, code, schedule) !== null && eventTime(bells, `P${m[1]}_END`, schedule) !== null ? [Number(m[1])] : [];
    })
    .sort((a, b) => a - b);
}

/** Names that did not match, counted once each. */
class Unmatched {
  private counts = new Map<string, number>();
  add(name: string) {
    this.counts.set(name, (this.counts.get(name) ?? 0) + 1);
  }
  report(issues: Issue[], level: Issue["level"], code: string, sheet: string) {
    for (const [name, lessons] of [...this.counts].sort(([a], [b]) => a.localeCompare(b))) issues.push({ level, sheet, code, params: { name, lessons } });
  }
}

export const slotKey = (l: Pick<TimetableLesson, "classCode" | "weekday" | "period" | "group">) =>
  `${l.classCode}|${l.weekday}|${l.period}|${l.group}`;

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const dayName = (weekday: number) => DAYS[weekday] ?? String(weekday);

export function resolveTimetable(raw: RawLesson[], ctx: TimetableContext, sheet = ""): TimetableParse {
  const issues: Issue[] = [];
  const classes = new Map(ctx.classes.map((c) => [classKey(c.code), c]));
  const subjects = new Map(ctx.subjects.flatMap((s) => [s.code, s.nameEn, ...s.timetableNames].map((n) => [nameKey(n), s.code] as const)));
  const teachers = new Map(ctx.teachers.flatMap((t) => [t.name, t.timetableName, t.email].filter(Boolean).map((n) => [nameKey(n), t.email] as const)));
  const noClass = new Unmatched();
  const noSubject = new Unmatched();
  const noTeacher = new Unmatched();
  const out = new Map<string, TimetableLesson>();

  for (const r of raw) {
    const error = (code: string, params: Issue["params"]) => issues.push({ level: "error", sheet, row: r.row, code, params });
    const cls = classes.get(classKey(r.classText));
    if (!cls) {
      noClass.add(r.classText || "-");
      continue;
    }
    if (r.weekday === null || ctx.weekendDays.includes(r.weekday)) {
      error("bad_day", { class: cls.code });
      continue;
    }
    const where = { class: cls.code, day: dayName(r.weekday), period: r.period ?? "-" };
    if (r.period === null || !ctx.periods[cls.schedule].includes(r.period)) {
      error("bad_period", { ...where, schedule: cls.schedule });
      continue;
    }
    const subjectCode = subjects.get(nameKey(r.subjectText));
    if (!subjectCode) {
      noSubject.add(r.subjectText || "-");
      continue;
    }
    const emails: string[] = [];
    for (const t of r.teachers) {
      const mail = teachers.get(nameKey(t));
      if (!mail) noTeacher.add(t);
      else if (!emails.includes(mail)) emails.push(mail);
    }
    const lesson: TimetableLesson = {
      classCode: cls.code, weekday: r.weekday, period: r.period, group: groupCode(r.group), subjectCode, room: r.room.trim() || null, teachers: emails,
    };
    const key = slotKey(lesson);
    const same = out.get(key);
    if (!same) out.set(key, lesson);
    else if (same.subjectCode === subjectCode) {
      // Two rows for one lesson: two teachers sharing it.
      for (const e of emails) if (!same.teachers.includes(e)) same.teachers.push(e);
    } else error("two_lessons", { ...where, first: same.subjectCode, second: subjectCode });
  }

  noClass.report(issues, "warning", "unknown_class", sheet);
  noSubject.report(issues, "error", "unknown_subject", sheet);
  noTeacher.report(issues, "warning", "unknown_teacher", sheet);

  const lessons = [...out.values()].sort(
    (a, b) => a.classCode.localeCompare(b.classCode, "en", { numeric: true }) || a.weekday - b.weekday || a.period - b.period || a.group.localeCompare(b.group),
  );

  // A whole-class lesson and a group lesson at the same time would count the same students twice.
  const slots = new Map<string, TimetableLesson[]>();
  for (const l of lessons) slots.set(`${l.classCode}|${l.weekday}|${l.period}`, [...(slots.get(`${l.classCode}|${l.weekday}|${l.period}`) ?? []), l]);
  for (const ls of slots.values()) {
    if (ls.length > 1 && ls.some((l) => !l.group)) {
      issues.push({ level: "error", sheet, code: "class_and_group", params: { class: ls[0].classCode, day: dayName(ls[0].weekday), period: ls[0].period } });
    }
  }

  // The same subject in two classes at once is a joined lesson; another subject is a clash.
  const busy = new Map<string, TimetableLesson>();
  for (const l of lessons) {
    for (const t of l.teachers) {
      const key = `${t}|${l.weekday}|${l.period}`;
      const other = busy.get(key);
      if (!other) busy.set(key, l);
      else if (other.subjectCode !== l.subjectCode) {
        const name = ctx.teachers.find((x) => x.email === t)?.name ?? t;
        issues.push({ level: "warning", sheet, code: "teacher_clash", params: { name, day: dayName(l.weekday), period: l.period, first: other.classCode, second: l.classCode } });
      }
    }
  }
  const unnamed = lessons.filter((l) => !l.teachers.length).length;
  if (unnamed) issues.push({ level: "warning", sheet, code: "lessons_without_teacher", params: { lessons: unnamed } });
  for (const c of ctx.classes) {
    if (!lessons.some((l) => l.classCode === c.code)) issues.push({ level: "warning", sheet, code: "class_without_lessons", params: { class: c.code } });
  }
  if (!lessons.length) issues.push({ level: "error", sheet, code: "no_lessons" });
  return { lessons: issues.some((i) => i.level === "error") ? null : lessons, issues };
}

export interface TimetableDiff {
  added: TimetableLesson[];
  changed: { before: TimetableLesson; after: TimetableLesson }[];
  removed: TimetableLesson[];
  unchanged: number;
}

const content = (l: TimetableLesson) => `${l.subjectCode}|${l.room ?? ""}|${[...l.teachers].sort().join(",")}`;

export function diffTimetable(before: TimetableLesson[], after: TimetableLesson[]): TimetableDiff {
  const old = new Map(before.map((l) => [slotKey(l), l]));
  const d: TimetableDiff = { added: [], changed: [], removed: [], unchanged: 0 };
  for (const l of after) {
    const b = old.get(slotKey(l));
    old.delete(slotKey(l));
    if (!b) d.added.push(l);
    else if (content(b) !== content(l)) d.changed.push({ before: b, after: l });
    else d.unchanged++;
  }
  d.removed = [...old.values()];
  return d;
}
