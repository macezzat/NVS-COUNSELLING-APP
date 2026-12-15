"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { checkContext, loadYearStudents, studentPayload } from "@/lib/students/load";
import { readStudentImport } from "@/lib/students/parse";
import { createClient } from "@/lib/supabase/server";

// The database checks every step again (app.apply_student_import, access rules) and writes the
// audit log, so nothing here can bypass them.

const MAX_BYTES = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN = ["batch_has_errors", "batch_already_applied", "batch_not_found", "batch_stale", "not_authorised"];

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  return { lang, page: `/${lang}/admin/students` };
}

export async function uploadStudents(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "students.manage");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect(`${page}?error=no_file`);
  if (file.size > MAX_BYTES) redirect(`${page}?error=too_large`);
  const current = await currentSetup();
  if (!current) redirect(`${page}?error=no_year`);

  // The file is read in memory and not kept: only its name, fingerprint and checked rows are stored.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const supabase = await createClient();
  const students = await loadYearStudents(supabase, current.yearId, current.setup);
  const result = readStudentImport(bytes, await checkContext(supabase, current.setup, students));
  const { data, error } = await supabase
    .from("student_import_batches")
    .insert({
      academic_year_id: current.yearId,
      file_name: file.name.slice(0, 200),
      file_sha256: createHash("sha256").update(bytes).digest("hex"),
      has_errors: result.data === null,
      issues: JSON.parse(JSON.stringify(result.issues)),
      data: result.data ? JSON.parse(JSON.stringify({ routes: result.data.routes, students: result.data.students.map(studentPayload) })) : null,
    })
    .select("id")
    .single();
  if (error || !data) redirect(`${page}?error=invalid`);
  redirect(`${page}?batch=${data.id}`);
}

export async function applyStudents(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "students.manage");
  const batch = String(form.get("batch") ?? "");
  if (!UUID.test(batch)) redirect(`${page}?error=batch_not_found`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_student_import", { p_batch: batch });
  if (error) redirect(`${page}?batch=${batch}&error=${KNOWN.includes(error.message) ? error.message : "invalid"}`);
  redirect(`${page}?batch=${batch}&applied=1`);
}
