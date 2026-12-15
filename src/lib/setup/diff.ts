/**
 * What an import would change against the year already in the app. Pure: both sides are passed in.
 * Rows are matched on the same natural keys the database uses (code, class, order...).
 */
import type { Issue, RoleHolder, YearSetup } from "./types";

export interface SectionDiff {
  added: string[];
  changed: string[];
  removed: string[];
}

export interface SetupDiff {
  /** The year name is not in the app yet. */
  newYear: boolean;
  /** Year fields whose value changes, e.g. ["firstDay"]. */
  yearFields: string[];
  calendar: SectionDiff;
  bells: SectionDiff;
  buildings: SectionDiff;
  classes: SectionDiff;
  targets: SectionDiff;
  routine: SectionDiff;
  /** Role holders: added (role not held yet) or changed (held by someone else). Nobody is removed. */
  holders: SectionDiff;
  /** Weekly duty rotas (gate duty and others), one row per duty, weekday and person. */
  duties: SectionDiff;
  departments: SectionDiff;
  teachers: SectionDiff;
  subjects: SectionDiff;
}

export const SECTIONS = ["calendar", "bells", "buildings", "classes", "targets", "routine", "holders", "duties", "departments", "teachers", "subjects"] as const;
export type Section = (typeof SECTIONS)[number];

/** JSON with keys in sorted order: rows read back from the database (jsonb) come in another key order. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

function diffBy<T>(before: T[], after: T[], key: (row: T) => string, view: (row: T) => unknown): SectionDiff {
  const old = new Map(before.map((r) => [key(r), canonical(view(r))]));
  const next = new Map(after.map((r) => [key(r), canonical(view(r))]));
  const added: string[] = [];
  const changed: string[] = [];
  for (const [k, v] of next) {
    if (!old.has(k)) added.push(k);
    else if (old.get(k) !== v) changed.push(k);
  }
  const removed = [...old.keys()].filter((k) => !next.has(k));
  return { added, changed, removed };
}

const diffKept: typeof diffBy = (before, after, key, view) =>
  after?.length ? diffBy(before ?? [], after, key, view) : { added: [], changed: [], removed: [] };

const holderKey = (h: Pick<RoleHolder, "roleCode" | "buildingCode">) =>
  h.buildingCode ? `${h.roleCode} ${h.buildingCode}` : h.roleCode;

function diffHolders(before: RoleHolder[], after: RoleHolder[]): SectionDiff {
  const held = new Map<string, Set<string>>();
  for (const h of before) {
    const k = holderKey(h);
    held.set(k, (held.get(k) ?? new Set()).add(h.email.toLowerCase()));
  }
  const added: string[] = [];
  const changed: string[] = [];
  for (const h of after) {
    const now = held.get(holderKey(h));
    const label = `${holderKey(h)}: ${h.name}`;
    if (!now?.size) added.push(label);
    else if (!now.has(h.email.toLowerCase())) changed.push(label);
  }
  return { added, changed, removed: [] };
}

export function diffSetup(current: YearSetup | null, next: YearSetup): SetupDiff {
  const c: YearSetup = current ?? {
    year: next.year,
    calendar: [],
    bells: [],
    buildings: [],
    classes: [],
    targets: [],
    routine: [],
    holders: [],
    duties: [],
    departments: [],
    teachers: [],
    subjects: [],
  };
  const yearFields = current
    ? (Object.keys(next.year) as (keyof YearSetup["year"])[]).filter(
        (k) => canonical(current.year[k]) !== canonical(next.year[k]),
      )
    : [];
  return {
    newYear: current === null,
    yearFields,
    calendar: diffBy(c.calendar, next.calendar, (e) => `${e.from} ${e.nameEn}`, (e) => e),
    bells: diffBy(c.bells, next.bells, (b) => b.code, (b) => b),
    // Emails are not stored with the building (they become role assignments, compared below).
    buildings: diffBy(c.buildings, next.buildings, (b) => b.code, (b) => ({ ...b, supervisorEmail: null, counsellorEmail: null })),
    classes: diffBy(c.classes, next.classes, (x) => x.code, (x) => x),
    targets: diffBy(c.targets, next.targets, (t) => t.code, (t) => ({ ...t, valueNumber: t.valueNumber === null ? null : Number(t.valueNumber) })),
    routine: diffBy(c.routine, next.routine, (r) => String(r.order), (r) => r),
    holders: diffHolders(c.holders, next.holders),
    duties: diffBy(
      c.duties ?? [],
      next.duties ?? [],
      (d) => `${d.duty} ${DAY_NAMES[d.weekday]}: ${d.email.toLowerCase()}`,
      () => true,
    ),
    // A workbook without these sheets leaves the app's lists as they are.
    departments: diffKept(c.departments, next.departments, (d) => d.code, (d) => ({
      en: d.nameEn, ar: d.nameAr, senior: d.seniorEmail, heads: d.heads.map((h) => `${h.email} ${h.grades.join(",")}`).sort(),
    })),
    teachers: diffKept(c.teachers, next.teachers, (x) => x.email, (x) => ({ d: [...x.departments].sort(), t: x.timetableName })),
    subjects: diffKept(c.subjects, next.subjects, (x) => x.code, (x) => x),
  };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const hasChanges = (d: SectionDiff) => d.added.length + d.changed.length + d.removed.length > 0;

/** Fills "{name}" placeholders in a message with an issue's values. */
export function formatMessage(template: string, params: Issue["params"] = {}): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (params && key in params ? String(params[key]) : all));
}
