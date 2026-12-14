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
