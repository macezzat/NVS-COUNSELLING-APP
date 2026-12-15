"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { dateParam } from "@/components/attendance/text";
import { hasLocale } from "@/i18n/locales";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { teacherDirectory, timetableContext } from "@/lib/lessons/load";
import { createClient } from "@/lib/supabase/server";
import { readTimetable } from "@/lib/timetable/workbook";

// The database checks every step again (app.apply_timetable, access rules) and writes the audit log.

const MAX_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const KNOWN = ["batch_has_errors", "batch_already_applied", "batch_not_found", "date_outside_year", "date_has_lessons", "not_authorised"];

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  return { lang, page: `/${lang}/admin/timetable` };
}

export async function uploadTimetable(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "timetable.manage");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect(`${page}?error=no_file`);
  if (file.size > MAX_BYTES) redirect(`${page}?error=too_large`);
  const current = await currentSetup();
  if (!current) redirect(`${page}?error=no_year`);
  const from = dateParam(form.get("from"), "");
  if (!from || from < current.setup.year.staffReturn || from > current.setup.year.lastDay) redirect(`${page}?error=date_outside_year`);

  // The file is read in memory and not kept: only its name, fingerprint and lessons are stored.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const supabase = await createClient();
  const result = readTimetable(bytes, timetableContext(current.setup, await teacherDirectory(supabase)));
  const { data, error } = await supabase
    .from("timetable_import_batches")
    .insert({
      academic_year_id: current.yearId,
      file_name: file.name.slice(0, 200),
      file_sha256: createHash("sha256").update(bytes).digest("hex"),
      source: result.source,
      valid_from: from,
      has_errors: result.lessons === null,
      issues: JSON.parse(JSON.stringify(result.issues)),
      data: result.lessons ? JSON.parse(JSON.stringify(result.lessons)) : null,
    })
    .select("id")
    .single();
  if (error || !data) redirect(`${page}?error=invalid`);
  redirect(`${page}?batch=${data.id}`);
}

export async function applyTimetable(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "timetable.manage");
  const batch = String(form.get("batch") ?? "");
  if (!UUID.test(batch)) redirect(`${page}?error=batch_not_found`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_timetable", { p_batch: batch });
  if (error) redirect(`${page}?batch=${batch}&error=${KNOWN.includes(error.message) ? error.message : "invalid"}`);
  redirect(`${page}?batch=${batch}&applied=1`);
}
