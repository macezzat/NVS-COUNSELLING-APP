import "server-only";
import { can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { allRows } from "@/lib/supabase/all-rows";
import type { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { counts, type CaseStep } from "./rules";

type Client = Awaited<ReturnType<typeof createClient>>;
type Fn = Database["public"]["Functions"];
export type HrStaffRow = Fn["hr_staff"]["Returns"][number];
export type HrCaseRow = Fn["hr_case_list"]["Returns"][number];
export type LateDutyRow = Database["public"]["Tables"]["late_duties"]["Row"];

/** A recorded step of a case, as hr_case_list gives it. */
export interface StepRow {
  step: CaseStep;
  body: string;
  detail: { decision?: string; period?: string; how?: "receipt" | "letter"; letter?: string };
  on: string;
  at: string;
  byEn: string | null;
  byAr: string | null;
}

function read<T>(what: string, { data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(`The ${what} could not be read: ${error.message}`);
  return data as T;
}

/** HR opens every record and the archive; everyone else only their own current record. */
export const hrAccess = (user: CurrentUser) => ({ all: can(user, "warnings.hr") });
export const mayOpenRecord = (user: CurrentUser, staffId: string, archive: boolean) => can(user, "warnings.hr") || (!archive && user.id === staffId);

export const loadHrStaff = async (supabase: Client) => read("staff list", await supabase.rpc("hr_staff", {}));

/** Logs the opening first (the database refuses anyone else). */
export async function openRecord(supabase: Client, staffId: string, archive: boolean) {
  const { error } = await supabase.rpc("open_staff_record", { p_staff: staffId, p_archive: archive });
  if (error) throw new Error(`The opening could not be logged: ${error.message}`);
}

export const loadCases = (supabase: Client, filter: { staffId?: string; archive?: boolean }): Promise<HrCaseRow[]> =>
  allRows((a, b) => supabase.rpc("hr_case_list", { p_staff: filter.staffId, p_archive: filter.archive ?? false }).range(a, b));
export const loadCase = async (supabase: Client, id: string) => read("case", await supabase.rpc("hr_case_list", { p_id: id }))[0];
export const stepsOf = (c: Pick<HrCaseRow, "steps">) => (c.steps ?? []) as unknown as StepRow[];

export const loadStaffWarnings = (supabase: Client, staffId: string, archive: boolean) =>
  allRows((a, b) => supabase.rpc("warning_list", { p_staff: staffId, p_archive: archive }).range(a, b));

/** Late duties the person may read: since `from` (the six months) or, for the archive, before it. */
export async function loadLateDuties(supabase: Client, staffId: string, range: { from?: string | null; before?: string | null }): Promise<LateDutyRow[]> {
  return allRows((a, b) => {
    let q = supabase.from("late_duties").select("*").eq("staff_id", staffId);
    if (range.from) q = q.gte("on_date", range.from);
    if (range.before) q = q.lt("on_date", range.before);
    return q.order("on_date", { ascending: false }).order("due_at").range(a, b);
  });
}

/** The person's acknowledgements: the accepted texts and the receipts. */
export async function loadAcknowledgements(supabase: Client, staffId: string) {
  return read(
    "acknowledgements",
    await supabase.from("acknowledgements").select("id, code, version, ref_entity, ref_id, accepted_at, language").eq("staff_id", staffId).order("accepted_at", { ascending: false }),
  );
}

/** Name of the person whose record is open: HR reads it from its own list (HR cannot read the staff table), others are themselves. */
export async function recordPerson(supabase: Client, user: CurrentUser, staffId: string): Promise<{ id: string; nameEn: string; nameAr: string; active: boolean; postsEn: string | null; postsAr: string | null } | null> {
  if (!can(user, "warnings.hr")) return user.id === staffId ? { id: user.id, nameEn: user.nameEn, nameAr: user.nameAr, active: true, postsEn: null, postsAr: null } : null;
  const row = (await loadHrStaff(supabase)).find((r) => r.staff_id === staffId);
  return row ? { id: row.staff_id, nameEn: row.name_en, nameAr: row.name_ar, active: row.active, postsEn: row.posts_en, postsAr: row.posts_ar } : null;
}

/**
 * Everything of one record. Current: escalations that still count, late duties of the last ESC_MONTHS (without
 * the target, of this school year), open cases and the acknowledgements. Archive (HR only): the rest.
 */
export async function loadRecord(supabase: Client, staffId: string, archive: boolean, ctx: { today: string; yearId: string; escMonths: number | null }) {
  const [warnings, late, cases, acks] = await Promise.all([
    loadStaffWarnings(supabase, staffId, archive),
    loadLateDuties(supabase, staffId, {}),
    loadCases(supabase, { staffId, archive }),
    archive ? Promise.resolve(null) : loadAcknowledgements(supabase, staffId),
  ]);
  const current = (l: LateDutyRow) => counts(l.on_date, ctx.today, ctx.escMonths, l.academic_year_id === ctx.yearId);
  return { warnings, late: late.filter((l) => current(l) !== archive), cases, acks };
}
