import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { SignedEntry } from "./rules";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Kinds of record that can show who signed them (app.record_visible decides who may see it). */
export type SignedEntity =
  | "attendance_registers" | "attendance_reports" | "bus_checks" | "late_arrivals" | "parent_contacts" | "followup_cases" | "followup_actions"
  | "lesson_registers" | "mark_deductions" | "duty_warnings" | "acknowledgements" | "meetings" | "meeting_people" | "hr_cases" | "hr_case_steps";

export interface Signed extends SignedEntry {
  name_en: string;
  name_ar: string;
  posts_en: string | null;
  posts_ar: string | null;
  code: string;
  /** The signature as a data address for an image. */
  picture: string;
}

/** Signed entries of records the person may read. Asked for in parts: the API cuts an answer at 1,000 rows. */
export async function loadSigned(supabase: Client, entity: SignedEntity, ids: string[]): Promise<Signed[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200));
  const answers = await Promise.all(parts.map((p) => supabase.rpc("record_signatures", { p_entity: entity, p_ids: p })));
  const pictures = new Map<string, string>();
  const rows = answers.flatMap(({ data, error }) => {
    if (error) throw new Error(`The signatures could not be read: ${error.message}`);
    for (const r of data) if (r.image) pictures.set(r.signature_id, dataUrl(r.image));
    return data;
  });
  return rows.map((r) => ({ ...r, picture: pictures.get(r.signature_id) ?? "" }));
}

/** When the staff members confirmed receipt of escalations: escalation id to the acknowledgement. */
export async function loadReceipts(supabase: Client, warnings: string[]): Promise<Map<string, { id: string; at: string }>> {
  if (!warnings.length) return new Map();
  const { data, error } = await supabase.from("acknowledgements").select("id, ref_id, accepted_at").eq("ref_entity", "duty_warnings").in("ref_id", warnings.slice(0, 300));
  if (error) throw new Error(`The receipts could not be read: ${error.message}`);
  return new Map(data.map((r) => [r.ref_id!, { id: r.id, at: r.accepted_at }]));
}

/** Base64 from the database comes in lines of 76 characters. */
export const dataUrl = (base64: string) => `data:image/png;base64,${base64.replace(/\s/g, "")}`;

/** The newest version of each text, in the order shown. */
export async function loadTexts(supabase: Client) {
  const { data, error } = await supabase.from("acknowledgement_texts").select("*").order("position").order("version", { ascending: false });
  if (error) throw new Error(`The texts could not be read: ${error.message}`);
  return data.filter((t, i) => data.findIndex((x) => x.code === t.code) === i);
}
