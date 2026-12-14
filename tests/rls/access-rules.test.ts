/**
 * Access rules (Row Level Security) on the DEVELOPMENT Supabase project, checked by signing in
 * as each invented test staff member with the public key only, as the app does.
 * Run: npm run test:rls   (needs .env.development.local with the dev project and DEV_LOGIN_PASSWORD)
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const password = process.env.DEV_LOGIN_PASSWORD!;
if (!url || !key || !password || url.includes("tudrgzthchkaeekevvbu")) {
  throw new Error("Access-rule tests need the development project settings in .env.development.local.");
}

type Client = SupabaseClient<Database>;
const anon = (): Client => createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
async function as(email: string): Promise<Client> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

const HEAD = "head.office@nvs-dev.test";
const SUPERVISOR = "supervisor.b7@nvs-dev.test";
const ADMIN = "app.admin@nvs-dev.test";
const COVER = "cover.b8@nvs-dev.test";
let head: Client;

beforeAll(async () => {
  head = await as(HEAD);
});
afterAll(async () => {
  // Leave the cover test user active for the next run.
  await head.from("staff").update({ active: true }).eq("email", COVER);
});

describe("without signing in (public key only)", () => {
  it("cannot read any table", async () => {
    const c = anon();
    for (const table of ["staff", "roles", "role_actions", "role_assignments", "academic_years", "audit_log"] as const) {
      const { data, error } = await c.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
  });
  it("cannot add staff", async () => {
    const { error } = await anon().from("staff").insert({ email: "intruder@nvs-dev.test", name_en: "Intruder" });
    expect(error).not.toBeNull();
  });
});

describe("building supervisor", () => {
  it("sees only their own staff record and roles", async () => {
    const c = await as(SUPERVISOR);
    const { data: staff } = await c.from("staff").select("email");
    expect(staff?.map((s) => s.email)).toEqual([SUPERVISOR]);
    const { data: roles } = await c.from("role_assignments").select("role_code, building_code");
    expect(roles).toEqual([{ role_code: "BUILDING_SUPERVISOR", building_code: "B7" }]);
  });
  it("cannot add staff, assign roles or read the audit log", async () => {
    const c = await as(SUPERVISOR);
    expect((await c.from("staff").insert({ email: "x.sup@nvs-dev.test", name_en: "X" })).error).not.toBeNull();
    const { data: me } = await c.from("staff").select("id").single();
    const { data: year } = await c.from("academic_years").select("id").eq("is_current", true).single();
    const { error } = await c.from("role_assignments").insert({
      staff_id: me!.id, role_code: "HEAD_SCO", academic_year_id: year!.id, starts_on: "2026-08-16",
    });
    expect(error).not.toBeNull();
    expect((await c.from("audit_log").select("id").limit(1)).data ?? []).toEqual([]);
  });
});

describe("app data administrator", () => {
  it("manages the staff list but cannot read the audit log", async () => {
    const c = await as(ADMIN);
    const { data } = await c.from("staff").select("email");
    expect((data ?? []).length).toBeGreaterThan(1);
    expect((await c.from("audit_log").select("id").limit(1)).data ?? []).toEqual([]);
  });
});

describe("Head of Office", () => {
  it("adds staff, and the change is in the audit log", async () => {
    const email = `rls.${Date.now()}@nvs-dev.test`;
    const { data: added, error } = await head.from("staff").insert({ email, name_en: "RLS Test" }).select("id").single();
    expect(error).toBeNull();
    const { data: entries } = await head.from("audit_log").select("action, entity, entity_id").eq("entity_id", added!.id);
    expect(entries).toContainEqual({ action: "insert", entity: "staff", entity_id: added!.id });
  });
  it("cannot close their own access", async () => {
    const { data: me } = await head.from("staff").select("id").eq("email", HEAD).single();
    const { error } = await head.from("staff").update({ active: false }).eq("id", me!.id);
    expect(error?.hint).toBe("self");
  });
  it("closing someone's access hides all data from them at once", async () => {
    const cover = await as(COVER);
    expect((await cover.from("staff").select("email")).data).toEqual([{ email: COVER }]);
    await head.from("staff").update({ active: false }).eq("email", COVER);
    expect((await cover.from("staff").select("email")).data ?? []).toEqual([]);
    expect((await cover.from("roles").select("code")).data ?? []).toEqual([]);
  });
});

describe("year setup (Annual Setup Workbook import)", () => {
  const SETUP_TABLES = ["calendar_entries", "bell_events", "buildings", "classes", "targets", "routine_items"] as const;
  const sha = "0".repeat(64);
  const previewBatch = (c: Client) =>
    c.from("import_batches").insert({ file_name: "rls-test.xlsx", file_sha256: sha, has_errors: true, issues: [] }).select("id").single();

  it("signed-out visitors cannot read setup tables, batches or apply an import", async () => {
    const c = anon();
    for (const table of [...SETUP_TABLES, "import_batches"] as const) {
      const { data, error } = await c.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    expect((await c.rpc("apply_year_import", { p_batch: crypto.randomUUID() })).error).not.toBeNull();
  });

  it("active staff read the setup tables but cannot change them", async () => {
    const c = await as(SUPERVISOR);
    for (const table of SETUP_TABLES) {
      expect((await c.from(table).select("*").limit(1)).error, table).toBeNull();
    }
    const { data: year } = await c.from("academic_years").select("id").eq("is_current", true).single();
    const { error } = await c.from("targets").insert({ academic_year_id: year!.id, code: "RLS_TEST", name_en: "x", value_text: "1" });
    expect(error).not.toBeNull();
  });

  it("a supervisor cannot read or add import batches, apply one or change the current year", async () => {
    const c = await as(SUPERVISOR);
    expect((await c.from("import_batches").select("id").limit(1)).data ?? []).toEqual([]);
    expect((await previewBatch(c)).error).not.toBeNull();
    const { data: batch } = await previewBatch(head);
    const apply = await c.rpc("apply_year_import", { p_batch: batch!.id });
    expect(apply.error?.message).toBe("not_authorised");
    const { data: year } = await c.from("academic_years").select("id").eq("is_current", true).single();
    expect((await c.rpc("make_year_current", { p_year: year!.id })).error?.message).toBe("not_authorised");
  });

  it("the app data administrator and Head of Office add preview batches; one with errors cannot be applied", async () => {
    for (const c of [await as(ADMIN), head]) {
      const { data: batch, error } = await previewBatch(c);
      expect(error).toBeNull();
      expect((await c.from("import_batches").select("status").eq("id", batch!.id).single()).data?.status).toBe("preview");
      expect((await c.rpc("apply_year_import", { p_batch: batch!.id })).error?.message).toBe("batch_has_errors");
    }
  });

  it("a batch cannot be added as already applied, or changed afterwards", async () => {
    const { error } = await head
      .from("import_batches")
      .insert({ file_name: "x.xlsx", file_sha256: sha, has_errors: false, status: "applied" });
    expect(error).not.toBeNull();
    const { data: batch } = await previewBatch(head);
    const { data: updated } = await head.from("import_batches").update({ has_errors: false }).eq("id", batch!.id).select("id");
    expect(updated ?? []).toEqual([]);
  });
});

describe("control engine (confirmations, absence and cover, alert receipts)", () => {
  const SUBS = "substitutions@nvs-dev.test";
  const TEACHER = "teacher@nvs-dev.test";
  const okOrDone = (error: { message: string } | null) => error === null || error.message === "already_confirmed";

  it("signed-out visitors cannot read or confirm anything", async () => {
    const c = anon();
    for (const table of ["task_confirmations", "staff_absences", "alert_receipts"] as const) {
      const { data, error } = await c.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    expect((await c.rpc("confirm_task", { p_building: "B7", p_task: 17, p_slot: "" })).error).not.toBeNull();
  });

  it("a supervisor confirms only their own building, only live tasks, and never writes the table directly", async () => {
    const c = await as(SUPERVISOR);
    expect(okOrDone((await c.rpc("confirm_task", { p_building: "B7", p_task: 38, p_slot: "" })).error)).toBe(true);
    expect((await c.rpc("confirm_task", { p_building: "B7", p_task: 38, p_slot: "" })).error?.message).toBe("already_confirmed");
    expect((await c.rpc("confirm_task", { p_building: "B6", p_task: 38, p_slot: "" })).error?.message).toBe("not_authorised");
    expect((await c.rpc("confirm_task", { p_building: "B7", p_task: 40, p_slot: "" })).error?.message).toBe("not_a_confirm_task");
    const { data: year } = await c.from("academic_years").select("id").eq("is_current", true).single();
    const { error } = await c.from("task_confirmations").insert({
      academic_year_id: year!.id, on_date: "2026-09-01", building_code: "B7", task_no: 17, slot: "",
    });
    expect(error).not.toBeNull(); // no back-dating: only the function writes, with today's date
  });

  it("only the substitutions officer and Head of Office record absences; the cover works in that building that day only", async () => {
    const sup = await as(SUPERVISOR);
    const subs = await as(SUBS);
    const { data: b6sup } = await head.from("staff").select("id").eq("email", "supervisor.b6@nvs-dev.test").single();
    const { data: teacher } = await head.from("staff").select("id").eq("email", TEACHER).single();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
    const args = { p_staff: b6sup!.id, p_date: today, p_building: "B6", p_reason: "RLS test" };
    expect((await sup.rpc("record_absence", args)).error?.message).toBe("not_authorised");

    const recorded = await subs.rpc("record_absence", args);
    expect(recorded.error === null || recorded.error.message === "already_recorded").toBe(true);
    const { data: absence } = await subs.from("staff_absences").select("id, cover_staff_id").eq("staff_id", b6sup!.id).eq("on_date", today).single();
    if (!absence!.cover_staff_id) {
      expect((await sup.rpc("assign_cover", { p_absence: absence!.id, p_cover: teacher!.id })).error?.message).toBe("not_authorised");
      expect((await subs.rpc("assign_cover", { p_absence: absence!.id, p_cover: teacher!.id })).error).toBeNull();
    }
    const cover = await as(TEACHER);
    expect(okOrDone((await cover.rpc("confirm_task", { p_building: "B6", p_task: 18, p_slot: "" })).error)).toBe(true);
    expect((await cover.rpc("confirm_task", { p_building: "B7", p_task: 18, p_slot: "" })).error?.message).toBe("not_authorised");
    expect((await sup.from("staff_absences").select("id").eq("building_code", "B6")).data ?? []).toEqual([]);
  });

  it("each person logs only their own alert views; the Head of Office reads them all", async () => {
    const key = `2026-12-14|B7|17||L1`;
    const sup = await as(SUPERVISOR);
    expect((await sup.rpc("log_alert_views", { p_keys: [key] })).error).toBeNull();
    expect((await sup.rpc("acknowledge_alert", { p_key: key })).error).toBeNull();
    const { data: mine } = await sup.from("alert_receipts").select("alert_key, acknowledged_at").eq("alert_key", key);
    expect(mine?.length).toBe(1);
    expect(mine![0].acknowledged_at).not.toBeNull();
    const teacher = await as(TEACHER);
    expect((await teacher.from("alert_receipts").select("id").eq("alert_key", key)).data ?? []).toEqual([]);
    expect(((await head.from("alert_receipts").select("id").eq("alert_key", key)).data ?? []).length).toBeGreaterThan(0);
    const { data: me } = await sup.from("staff").select("id").single();
    expect((await teacher.from("alert_receipts").insert({ staff_id: me!.id, alert_key: key })).error).not.toBeNull();
  });
});
