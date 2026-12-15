import type { YearSetup } from "@/lib/setup/types";
import { countStatuses, type BuildingProgress, type Counts } from "./rules";
import type { RegisterDay } from "./load";

export interface BuildingSummary {
  code: string;
  name: string;
  classes: number;
  /** Classes with students whose register is not complete. */
  open: string[];
  /** Completed registers only. */
  counts: Counts;
  hasBus: boolean;
  busCompletedAt: string | null;
  busConfirmedAt: string | null;
}

export const emptyCounts = (): Counts => ({ present: 0, absent: 0, excused: 0, late: 0, left_early: 0, total: 0 });

export function addCounts(a: Counts, b: Counts): Counts {
  const out = emptyCounts();
  for (const k of Object.keys(out) as (keyof Counts)[]) out[k] = a[k] + b[k];
  return out;
}

/** The checker's table: what is still open, and the figures of the completed registers. */
export function summarise(setup: Pick<YearSetup, "buildings" | "classes">, day: RegisterDay, progress: BuildingProgress[]): BuildingSummary[] {
  return setup.buildings.map((b) => {
    const p = progress.find((x) => x.building_code === b.code);
    let counts = emptyCounts();
    const open: string[] = [];
    let classes = 0;
    for (const c of setup.classes.filter((x) => x.buildingCode === b.code)) {
      const students = day.students.filter((s) => s.classCode === c.code);
      if (!students.length) continue;
      classes++;
      if (!day.registers.get(c.code)?.completedAt) open.push(c.code);
      else counts = addCounts(counts, countStatuses(students.length, students.flatMap((s) => day.entries.get(s.id) ?? [])));
    }
    return {
      code: b.code,
      name: b.name,
      classes,
      open,
      counts,
      hasBus: (p?.bus_students ?? 0) > 0,
      busCompletedAt: p?.bus_completed_at ?? null,
      busConfirmedAt: p?.bus_confirmed_at ?? null,
    };
  });
}
