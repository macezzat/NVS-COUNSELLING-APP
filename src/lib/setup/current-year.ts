import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { YearRow } from "./load";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The year asked for (?year=id), or else the current year; null when there is none. */
export async function pickYear(supabase: SupabaseClient<Database>, requested: unknown): Promise<YearRow | null> {
  const query = supabase.from("academic_years").select("*");
  const { data } =
    typeof requested === "string" && UUID.test(requested)
      ? await query.eq("id", requested).maybeSingle()
      : await query.eq("is_current", true).maybeSingle();
  return data;
}
