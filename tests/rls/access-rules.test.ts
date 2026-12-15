/**
 * Access rules (Row Level Security) on the DEVELOPMENT Supabase project, checked by signing in
 * as each invented test staff member with the public key only, as the app does.
 * Run: npm run test:rls   (needs .env.development.local with the dev project and DEV_LOGIN_PASSWORD)
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets, inventedSheets } from "@/lib/setup/test-workbook";
import type { Database, Json } from "@/lib/supabase/types";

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

describe("students, guardians and bus routes", () => {
  const REGISTRATION = "registration@nvs-dev.test";
  const RECEPTION = "reception@nvs-dev.test";
  const COUNSELLOR = "counsellor.b7@nvs-dev.test";
  // The teacher test user may hold a one-day cover role (cover tests), so "no access" uses this one.
  const NO_ACCESS = "substitutions@nvs-dev.test";
  const STUDENT_TABLES = ["students", "student_enrolments", "guardians", "student_guardians", "student_import_batches"] as const;
  const B7_CLASSES = ["1A"]; // invented year: 1A is the only class of Building 7

  it("signed-out visitors and staff without a student role see no students, guardians or uploads", async () => {
    for (const c of [anon(), await as(NO_ACCESS)]) {
      for (const table of STUDENT_TABLES) {
        const { data, error } = await c.from(table).select("*").limit(1);
        expect(error !== null || (data ?? []).length === 0, table).toBe(true);
      }
    }
  });

  it("a supervisor and a counsellor see their own building's students and guardians only", async () => {
    for (const email of [SUPERVISOR, COUNSELLOR]) {
      const c = await as(email);
      const { data: enrolments } = await c.from("student_enrolments").select("class_code, student_id");
      expect(enrolments!.length, email).toBeGreaterThan(0);
      expect(enrolments!.every((e) => B7_CLASSES.includes(e.class_code)), email).toBe(true);
      const ids = new Set(enrolments!.map((e) => e.student_id));
      const { data: students } = await c.from("students").select("id");
      expect(students!.every((s) => ids.has(s.id)), email).toBe(true);
      const { data: links } = await c.from("student_guardians").select("student_id");
      expect(links!.length, email).toBeGreaterThan(0);
      expect(links!.every((l) => ids.has(l.student_id)), email).toBe(true);
      expect(((await c.from("guardians").select("phone")).data ?? []).length, email).toBeGreaterThan(0);
    }
  });

  it("reception sees every building; the Head of Office too", async () => {
    for (const email of [RECEPTION, HEAD]) {
      const c = email === HEAD ? head : await as(email);
      const { data } = await c.from("student_enrolments").select("class_code");
      expect(new Set(data!.map((e) => e.class_code)).size, email).toBeGreaterThan(1);
    }
  });

  it("only the Registration Office and the app data administrator change students", async () => {
    const payload = { nameEn: "RLS Test Pupil", nameAr: "طالب اختبار", classCode: "1A", bus: false, status: "enrolled", guardians: [] };
    for (const email of [SUPERVISOR, RECEPTION, HEAD]) {
      const c = email === HEAD ? head : await as(email);
      expect((await c.rpc("save_student", { p_student_no: null, p_data: payload })).error?.message, email).toBe("not_authorised");
      expect((await c.from("student_import_batches").insert({ academic_year_id: crypto.randomUUID(), file_name: "x.xlsx", file_sha256: "0".repeat(64), has_errors: true })).error, email).not.toBeNull();
      expect((await c.rpc("apply_student_import", { p_batch: crypto.randomUUID() })).error?.message, email).toBe("not_authorised");
    }
    const reg = await as(REGISTRATION);
    // No direct writes, even for the Registration Office: only through the checked functions.
    expect((await reg.from("students").insert({ name_en: "Direct", name_ar: "مباشر" })).error).not.toBeNull();
    // The database refuses what looks like an ID number, a bad phone, or an unknown class.
    const bad = [
      [{ ...payload, nameEn: "Pupil 123456789" }, null],
      [{ ...payload, guardians: [{ name: "Test Guardian", relation: "Father", phone: "12345", mayCollect: true }] }, "phone_invalid"],
      [{ ...payload, classCode: "9Z" }, "class_unknown"],
      [{ ...payload, bus: true, routeCode: null }, "route_required"],
    ] as [Record<string, unknown>, string | null][];
    for (const [data, message] of bad) {
      const { error } = await reg.rpc("save_student", { p_student_no: null, p_data: data as Json });
      expect(error, JSON.stringify(data)).not.toBeNull();
      if (message) expect(error!.message).toBe(message);
    }
  });

  it("a year import cannot remove a class that still has students", async () => {
    const { data: year } = await head.from("academic_years").select("id").eq("is_current", true).single();
    const withStudents = (await head.rpc("classes_with_students", { p_year: year!.id })).data ?? [];
    // Run only when 6A has students (the e2e test adds them), so the import can never remove a class.
    if (!withStudents.includes("6A")) return;
    const sheets = inventedSheets();
    sheets.Classes = sheets.Classes.filter((r) => r[0] !== "6A");
    const { setup } = readYearSetup(buildXlsx(sheets));
    expect(setup).not.toBeNull();
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-no-6a.xlsx", file_sha256: "0".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error?.message).toBe("class_has_students");
    expect(((await head.from("classes").select("code").eq("code", "6A")).data ?? []).length).toBe(1);
  });
});

describe("attendance (registers, late arrivals, bus checks, absence documents)", () => {
  const CHECKER = "checker@nvs-dev.test";
  const COLLECTOR = "bus.collector@nvs-dev.test";
  const NURSE = "nurse@nvs-dev.test";
  const COUNSELLOR = "counsellor.b7@nvs-dev.test"; // on the invented gate rota every school day
  const RECEPTION = "reception@nvs-dev.test";
  const NO_ACCESS = "substitutions@nvs-dev.test";
  const TABLES = ["attendance_registers", "attendance_entries", "late_arrivals", "absence_documents", "bus_checks", "attendance_reports"] as const;
  const PDF = new TextEncoder().encode("%PDF-1.4\n% Invented medical note for tests\n%%EOF\n");
  const clockNow = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", timeStyle: "short" }).format(new Date());
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const dayBefore = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

  let yearId = "";
  let inB7 = ""; // a student of 1A (Building 7)
  let inB6 = ""; // a student of 5A (Building 6)
  let path = "";
  let documentId = "";

  beforeAll(async () => {
    // Today is a school day in the invented year, with the gate rota.
    const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-attendance.xlsx", file_sha256: "0".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    yearId = (await head.from("academic_years").select("id").eq("is_current", true).single()).data!.id;
    // A pupil of its own for each run, so earlier runs of the day do not matter.
    const reg = await as("registration@nvs-dev.test");
    const add = async (classCode: string) => {
      const { data: no, error } = await reg.rpc("save_student", {
        p_student_no: null,
        p_data: { nameEn: `RLS Attendance ${classCode} ${Date.now().toString(36)}`, nameAr: "طالب اختبار الحضور", classCode, bus: false, status: "enrolled", guardians: [] },
      });
      expect(error).toBeNull();
      return (await head.from("students").select("id").eq("student_no", no as string).single()).data!.id;
    };
    inB7 = await add("1A");
    inB6 = await add("5A");
  });

  it("signed-out visitors and staff without an attendance role read nothing and write nothing", async () => {
    for (const c of [anon(), await as(NO_ACCESS), await as(RECEPTION)]) {
      for (const table of TABLES) {
        const { data, error } = await c.from(table).select("*").limit(1);
        expect(error !== null || (data ?? []).length === 0, table).toBe(true);
      }
      expect((await c.rpc("save_register", { p_class: "1A", p_date: today, p_entries: [], p_complete: false, p_change_reason: null })).error).not.toBeNull();
      expect((await c.rpc("record_late_arrival", { p_student: inB7, p_arrived: "07:20", p_reason: "HOME", p_reason_text: null, p_brought_by: "ALONE", p_parent_informed: true })).error).not.toBeNull();
      expect((await c.rpc("report_attendance")).error).not.toBeNull();
      expect((await c.rpc("bus_absentees")).error).not.toBeNull();
    }
  });

  it("a supervisor takes only their own building's registers, through the function only", async (ctx) => {
    const c = await as(SUPERVISOR);
    const other = { p_class: "5A", p_date: today, p_entries: [{ student: inB6, status: "absent" }], p_complete: false, p_change_reason: "RLS test" };
    expect((await c.rpc("save_register", other)).error?.message).toBe("not_authorised");
    expect((await c.from("attendance_registers").insert({ academic_year_id: yearId, on_date: today, class_code: "1A" })).error).not.toBeNull();
    expect((await c.rpc("save_register", { ...other, p_class: "1A", p_date: dayBefore(today, -1) })).error).not.toBeNull(); // tomorrow
    if (clockNow < "07:30") ctx.skip();

    const args = (status: string, reason: string, change: string | null) => ({
      p_class: "1A", p_date: today, p_entries: [{ student: inB7, status, reason }], p_complete: false, p_change_reason: change,
    });
    expect((await c.rpc("save_register", args("excused", "", null))).error?.message).toBe("excuse_reason_required");
    expect((await c.rpc("save_register", args("late", "", null))).error?.message).toBe("status_invalid");
    expect((await c.rpc("save_register", args("absent", "", null))).error).toBeNull();
    if (clockNow > "08:00") {
      expect((await c.rpc("save_register", args("present", "", null))).error?.message).toBe("change_reason_required");
    }
    expect((await c.rpc("save_register", args("excused", "Invented fever", "Parent called"))).error).toBeNull();
    const { data: entries } = await c.from("attendance_entries").select("student_id, status, excuse_reason").eq("student_id", inB7);
    expect(entries).toEqual([{ student_id: inB7, status: "excused", excuse_reason: "Invented fever" }]);
    expect((await c.from("attendance_entries").update({ status: "present" }).eq("student_id", inB7).select("id")).data ?? []).toEqual([]);
    // Every register entry they can read is in their own building.
    const { data: registers } = await c.from("attendance_registers").select("class_code");
    expect(registers!.every((r) => r.class_code === "1A")).toBe(true);
  });

  it("the attendance checker sees and corrects every building and reports", async (ctx) => {
    if (clockNow < "07:30") ctx.skip();
    const c = await as(CHECKER);
    const { error } = await c.rpc("save_register", { p_class: "5A", p_date: today, p_entries: [{ student: inB6, status: "absent" }], p_complete: false, p_change_reason: "RLS test" });
    expect(error).toBeNull();
    const { data } = await c.from("attendance_registers").select("class_code").eq("on_date", today);
    const seen = data!.map((r) => r.class_code);
    for (const code of ["1A", "5A"]) expect(seen).toContain(code);
    expect((await c.rpc("report_attendance")).error).toBeNull();
    expect((await (await as(SUPERVISOR)).rpc("report_attendance")).error?.message).toBe("not_authorised");
  });

  it("gate duty records students of every building today, without seeing phones or registers of other buildings", async (ctx) => {
    if (clockNow < "07:30") ctx.skip();
    const gate = await as(COUNSELLOR);
    const args = { p_student: inB6, p_arrived: "07:20", p_reason: "TRAFFIC", p_reason_text: null, p_brought_by: "ALONE", p_parent_informed: true };
    expect((await gate.rpc("record_late_arrival", { ...args, p_arrived: "07:15" })).error?.message).toBe("not_late");
    expect((await gate.rpc("record_late_arrival", { ...args, p_arrived: "23:59" })).error?.message).toBe("time_invalid");
    expect((await gate.rpc("record_late_arrival", { ...args, p_reason: "OTHER" })).error?.message).toBe("reason_required");
    const { data: id, error } = await gate.rpc("record_late_arrival", args);
    expect(error).toBeNull();
    expect((await gate.rpc("record_late_arrival", args)).error?.message).toBe("already_recorded");
    expect((await gate.rpc("late_guardians", { p_student: inB6 })).error).toBeNull();
    const { data: guardians } = await gate.from("student_guardians").select("student_id, students!inner(student_enrolments!inner(class_code))");
    expect((guardians ?? []).every((g) => g.students.student_enrolments.every((e) => e.class_code === "1A"))).toBe(true);
    expect((await gate.from("attendance_entries").select("id").eq("student_id", inB6)).data ?? []).toEqual([]);

    // A supervisor who is not on the rota may not record another building's student.
    const sup = await as(SUPERVISOR);
    expect((await sup.rpc("record_late_arrival", args)).error?.message).toBe("not_authorised");
    expect((await sup.rpc("cancel_late_arrival", { p_id: id!, p_reason: "x" })).error?.message).toBe("not_authorised");

    const status = async () => (await head.from("attendance_entries").select("status").eq("student_id", inB6).single()).data?.status;
    expect(await status()).toBe("late");
    expect((await gate.rpc("cancel_late_arrival", { p_id: id!, p_reason: "RLS test" })).error).toBeNull();
    expect(await status()).toBe("absent"); // as the checker had marked
  });

  it("documents: uploaded for the own building only, opened by the approved roles only, every opening logged", async () => {
    const sup = await as(SUPERVISOR);
    path = `${yearId}/${inB7}/${crypto.randomUUID()}.pdf`;
    const store = (c: Client) => c.storage.from("absence-documents");
    const pdf = { contentType: "application/pdf" };
    expect((await store(sup).upload(`${yearId}/${inB6}/${crypto.randomUUID()}.pdf`, PDF, pdf)).error).not.toBeNull();
    expect((await store(await as(RECEPTION)).upload(`${yearId}/${inB7}/${crypto.randomUUID()}.pdf`, PDF, pdf)).error).not.toBeNull();
    expect((await store(sup).upload(path, PDF, pdf)).error).toBeNull();
    const record = { p_student: inB7, p_from: today, p_to: today, p_type: "medical", p_path: path, p_file_name: "invented.pdf", p_content_type: "application/pdf" };
    expect((await sup.rpc("add_absence_document", { ...record, p_student: inB6 })).error).not.toBeNull();
    expect((await sup.rpc("add_absence_document", { ...record, p_to: dayBefore(today, 3) })).error?.message).toBe("dates_invalid");
    const { data: id, error } = await sup.rpc("add_absence_document", record);
    expect(error).toBeNull();
    documentId = id!;
    // A recorded document cannot be deleted, even by the person who uploaded it.
    await store(sup).remove([path]);

    for (const email of [NURSE, COUNSELLOR, CHECKER, SUPERVISOR, "principal@nvs-dev.test"]) {
      const c = await as(email);
      expect((await c.rpc("log_document_view", { p_document: documentId })).data, email).toBe(path);
      expect((await store(c).download(path)).error, email).toBeNull();
    }
    for (const c of [anon(), await as(RECEPTION), await as(NO_ACCESS), await as(COLLECTOR)]) {
      expect((await c.rpc("log_document_view", { p_document: documentId })).error).not.toBeNull();
      expect((await store(c).download(path)).error).not.toBeNull();
      expect((await c.from("absence_documents").select("id")).data ?? []).toEqual([]);
    }
    const { data: views } = await head.from("audit_log").select("id").eq("entity", "absence_documents").eq("entity_id", documentId).eq("action", "view");
    expect(views!.length).toBe(5);
  });

  it("the nurse sees only students with documents, and no registers", async () => {
    const nurse = await as(NURSE);
    const { data: students } = await nurse.from("students").select("id");
    const { data: docs } = await nurse.from("absence_documents").select("student_id");
    const allowed = new Set(docs!.map((d) => d.student_id));
    expect(students!.length).toBeGreaterThan(0);
    expect(students!.every((s) => allowed.has(s.id))).toBe(true);
    expect((await nurse.from("attendance_entries").select("id").limit(1)).data ?? []).toEqual([]);
    expect((await nurse.from("guardians").select("id").limit(1)).data ?? []).toEqual([]);
  });

  it("only the bus roster collector confirms a roster, after the building completed it", async () => {
    expect((await (await as(SUPERVISOR)).rpc("confirm_bus_roster", { p_building: "B6" })).error?.message).toBe("not_authorised");
    const collector = await as(COLLECTOR);
    expect((await collector.rpc("confirm_bus_roster", { p_building: "B7" })).error?.message).toBe("bus_check_open"); // no bus students
    expect((await collector.rpc("save_bus_check", { p_building: "B6", p_entries: [], p_complete: true })).error?.message).toBe("not_authorised");
    expect((await collector.rpc("bus_absentees")).error).toBeNull();
    expect((await collector.from("attendance_entries").select("id").limit(1)).data ?? []).toEqual([]);
  });
});
