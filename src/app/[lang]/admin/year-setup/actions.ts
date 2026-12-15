"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { requirePermission } from "@/lib/auth/session";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { createClient } from "@/lib/supabase/server";

// The database checks every step again (app.apply_year_import, app.make_year_current, access rules)
// and writes the audit log, so nothing here can bypass them.

const MAX_WORKBOOK_BYTES = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN_ERRORS = ["batch_has_errors", "batch_already_applied", "batch_not_found", "no_role_in_year", "not_authorised", "class_has_students", "subject_in_use"];

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  return { lang, page: `/${lang}/admin/year-setup` };
}

const errorCode = (message: string | undefined) => (message && KNOWN_ERRORS.includes(message) ? message : "invalid");

export async function uploadWorkbook(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "setup.import");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect(`${page}?error=no_file`);
  if (file.size > MAX_WORKBOOK_BYTES) redirect(`${page}?error=too_large`);

  // The file is read in memory and not kept: only its name and fingerprint are stored.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = readYearSetup(bytes);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("import_batches")
    .insert({
      file_name: file.name.slice(0, 200),
      file_sha256: createHash("sha256").update(bytes).digest("hex"),
      year_name: result.setup?.year.name ?? null,
      has_errors: result.setup === null,
      issues: JSON.parse(JSON.stringify(result.issues)),
      setup: result.setup ? JSON.parse(JSON.stringify(result.setup)) : null,
    })
    .select("id")
    .single();
  if (error || !data) redirect(`${page}?error=invalid`);
  redirect(`${page}?batch=${data.id}`);
}

export async function applyImport(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "setup.import");
  const batch = String(form.get("batch") ?? "");
  if (!UUID.test(batch)) redirect(`${page}?error=batch_not_found`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_year_import", { p_batch: batch });
  if (error) redirect(`${page}?batch=${batch}&error=${errorCode(error.message)}`);
  redirect(`${page}?batch=${batch}&applied=1`);
}

export async function makeCurrent(form: FormData) {
  const { lang, page } = read(form);
  await requirePermission(lang, "setup.import");
  const year = String(form.get("year") ?? "");
  if (!UUID.test(year)) redirect(`${page}?error=invalid`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("make_year_current", { p_year: year });
  if (error) redirect(`${page}?error=${errorCode(error.message)}`);
  redirect(`${page}?current=1`);
}
