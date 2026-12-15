import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { YearSetup } from "@/lib/setup/types";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/types";
import { RELATIONS, type BusRoute, type CheckContext, type Relation, type StudentRow } from "./types";

type Client = SupabaseClient<Database>;

/** A student of the year with what the app needs around it. */
export interface YearStudent extends StudentRow {
  no: string;
  buildingCode: string;
}

const relationOf = (v: string): Relation => (RELATIONS as readonly string[]).includes(v) ? (v as Relation) : "Other guardian";

/**
 * Students of a year as the signed-in person may see them (the access rules decide: guardians
 * come back empty for people without guardians.read). Sorted by class, then English name.
 */
export async function loadYearStudents(supabase: Client, yearId: string, setup: YearSetup): Promise<YearStudent[]> {
  const building = new Map(setup.classes.map((c) => [c.code, c.buildingCode]));
  const data = await allRows((from, to) =>
    supabase
      .from("student_enrolments")
      .select(
        "class_code, bus, route_code, status, left_on, students!inner(student_no, name_en, name_ar, student_guardians(position, relation, may_collect, guardians(name, phone)))",
      )
      .eq("academic_year_id", yearId)
      .order("student_id")
      .range(from, to),
  );
  return data
    .map((e) => ({
      no: e.students.student_no,
      nameEn: e.students.name_en,
      nameAr: e.students.name_ar,
      classCode: e.class_code,
      bus: e.bus,
      routeCode: e.route_code,
      status: e.status === "left" ? ("left" as const) : ("enrolled" as const),
      leftOn: e.left_on,
      buildingCode: building.get(e.class_code) ?? "",
      guardians: [...(e.students.student_guardians ?? [])]
        .sort((a, b) => a.position - b.position)
        .filter((g) => g.guardians)
        .map((g) => ({ name: g.guardians!.name, relation: relationOf(g.relation), phone: g.guardians!.phone, mayCollect: g.may_collect })),
    }))
    .sort((a, b) => a.classCode.localeCompare(b.classCode, "en", { numeric: true }) || a.nameEn.localeCompare(b.nameEn));
}

export async function loadRoutes(supabase: Client, yearId: string): Promise<BusRoute[]> {
  const { data } = await supabase.from("bus_routes").select("code, name_en, name_ar, notes").eq("academic_year_id", yearId).order("code");
  return (data ?? []).map((r) => ({ code: r.code, nameEn: r.name_en, nameAr: r.name_ar, notes: r.notes }));
}

/** What the upload checks need (for student managers, who see every student). */
export async function checkContext(supabase: Client, setup: YearSetup, students: YearStudent[]): Promise<CheckContext> {
  const numbers = await allRows((from, to) => supabase.from("students").select("student_no").order("student_no").range(from, to));
  return {
    classes: new Map(setup.classes.map((c) => [c.code, { buildingCode: c.buildingCode, students: c.students }])),
    buildings: new Map(setup.buildings.map((b) => [b.code, { hasBus: b.hasBus }])),
    existing: new Map(students.map((s) => [s.no, s])),
    knownNumbers: new Set(numbers.map((n) => n.student_no)),
  };
}

/** The row as written to the database by app.write_student (no number, no row). */
export const studentPayload = (s: StudentRow) => ({
  no: s.no,
  nameEn: s.nameEn,
  nameAr: s.nameAr,
  classCode: s.classCode,
  bus: s.bus,
  routeCode: s.routeCode,
  status: s.status,
  leftOn: s.leftOn,
  guardians: s.guardians,
});
