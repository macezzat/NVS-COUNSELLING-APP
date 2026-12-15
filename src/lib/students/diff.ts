import { canonical } from "@/lib/setup/diff";
import type { BusRoute, StudentImport, StudentRow } from "./types";

/**
 * What applying an upload would change, against the students and routes the app holds for the
 * year. Pure. Students are matched by their app number; rows without one are new.
 */
export interface StudentDiff {
  added: string[];
  /** Number: list of changed fields (class, bus, guardians...). */
  changed: { no: string; name: string; fields: string[] }[];
  left: string[];
  /** Enrolled in the app but not in the file: left as they are. */
  missing: string[];
  unchanged: number;
  routes: { added: string[]; changed: string[]; removed: string[] };
}

const label = (s: StudentRow) => (s.no ? `${s.no} ${s.nameEn}` : `${s.nameEn} (${s.classCode})`);

const guardiansView = (s: StudentRow) => canonical(s.guardians.map((g) => [g.name, g.relation, g.phone, g.mayCollect]));

export function changedFields(before: StudentRow, after: StudentRow): string[] {
  const fields: string[] = [];
  if (before.nameEn !== after.nameEn || before.nameAr !== after.nameAr) fields.push("name");
  if (before.classCode !== after.classCode) fields.push("class");
  if (before.bus !== after.bus || before.routeCode !== after.routeCode) fields.push("bus");
  if (before.status !== after.status || before.leftOn !== after.leftOn) fields.push("status");
  if (guardiansView(before) !== guardiansView(after)) fields.push("guardians");
  return fields;
}

export function diffStudents(existing: Map<string, StudentRow>, routesBefore: BusRoute[], upload: StudentImport): StudentDiff {
  const diff: StudentDiff = { added: [], changed: [], left: [], missing: [], unchanged: 0, routes: { added: [], changed: [], removed: [] } };
  const seen = new Set<string>();
  for (const s of upload.students) {
    const before = s.no ? existing.get(s.no) : undefined;
    if (!before) {
      diff.added.push(label(s));
      continue;
    }
    seen.add(before.no!);
    const fields = changedFields(before, s);
    if (fields.length === 0) diff.unchanged++;
    else if (s.status === "left" && before.status !== "left") diff.left.push(label(s));
    else diff.changed.push({ no: before.no!, name: s.nameEn, fields });
  }
  for (const e of existing.values()) if (e.status === "enrolled" && e.no && !seen.has(e.no)) diff.missing.push(label(e));

  const before = new Map(routesBefore.map((r) => [r.code, r]));
  const after = new Set(upload.routes.map((r) => r.code));
  for (const r of upload.routes) {
    const b = before.get(r.code);
    if (!b) diff.routes.added.push(r.code);
    else if (canonical(b) !== canonical(r)) diff.routes.changed.push(r.code);
  }
  for (const code of before.keys()) if (!after.has(code)) diff.routes.removed.push(code);
  return diff;
}

export const hasStudentChanges = (d: StudentDiff) =>
  d.added.length + d.changed.length + d.left.length + d.routes.added.length + d.routes.changed.length + d.routes.removed.length > 0;
