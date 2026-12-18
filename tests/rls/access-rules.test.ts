/**
 * Access rules (Row Level Security) on the DEVELOPMENT Supabase project, checked by signing in
 * as each invented test staff member with the public key only, as the app does.
 * Run: npm run test:rls   (needs .env.development.local with the dev project and DEV_LOGIN_PASSWORD)
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isTeachingDay } from "@/lib/control/engine";
import { casesDue, limitsFrom } from "@/lib/followup/rules";
import { dutyLevels } from "@/lib/hr/late-duties";
import { addDays, addMonths, complaintDue } from "@/lib/hr/rules";
import { shiftWeek, subjectAbsence, weekStart } from "@/lib/lessons/follow-up";
import { checkKind } from "@/lib/lessons/rules";
import { nextDate, replyDue, schoolDay } from "@/lib/meetings/rules";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { datesBetween, isSchoolDay } from "@/lib/setup/school-days";
import { buildXlsx, controlTestSheets, inventedSheets } from "@/lib/setup/test-workbook";
import { ensureSignedUp, inventedSignature } from "@/lib/signature/test-signatures";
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
/** One sign-in per person and run: Supabase limits how many sign-ins it accepts in a few minutes. */
const signedIn = new Map<string, Client>();
async function as(email: string): Promise<Client> {
  const known = signedIn.get(email);
  if (known) return known;
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  // Nothing can be saved without a signature (step 8C).
  await ensureSignedUp(c, email);
  signedIn.set(email, c);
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
      const ids = new Set(enrolments!.filter((e) => B7_CLASSES.includes(e.class_code)).map((e) => e.student_id));
      // The counsellor may be on gate duty today, which shows every student's name (never guardians).
      if (email === SUPERVISOR) {
        expect(enrolments!.every((e) => B7_CLASSES.includes(e.class_code)), email).toBe(true);
        const { data: students } = await c.from("students").select("id");
        expect(students!.every((s) => ids.has(s.id)), email).toBe(true);
      }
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

describe("parent contacts and follow-up cases", () => {
  const TABLES = ["parent_contacts", "followup_cases", "followup_actions"] as const;
  const COUNSELLOR = "counsellor.b7@nvs-dev.test";
  const PRINCIPAL = "principal@nvs-dev.test";
  const TEACHER = "teacher@nvs-dev.test";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
  const schoolDays = datesBetween(setup!.year.firstDay, today).filter((d) => d < today && isTeachingDay(d, setup!));
  const contact = { direction: "outgoing", person: "Test Parent", channel: "phone", reason: "absence", outcome: "reached", given_reason: "Invented fever" };
  let inB7 = "";
  let inB6 = "";
  let registration: Client;

  const add = async (classCode: string) => {
    const { data: no, error } = await registration.rpc("save_student", {
      p_student_no: null,
      p_data: { nameEn: `RLS Follow-up ${classCode} ${Date.now().toString(36)}`, nameAr: "طالب اختبار المتابعة", classCode, bus: false, status: "enrolled", guardians: [] },
    });
    expect(error).toBeNull();
    return (await head.from("students").select("id").eq("student_no", no as string).single()).data!.id;
  };
  /** Marks a pupil on earlier school days and completes those registers. */
  const mark = async (student: string, days: string[], status: string) => {
    for (const day of days) {
      const { error } = await head.rpc("save_register", {
        p_class: "1A", p_date: day, p_entries: [{ student, status, reason: status === "excused" ? "Invented appointment" : "" }], p_complete: true, p_change_reason: "RLS test",
      });
      expect(error).toBeNull();
    }
  };
  const cases = async (student: string) =>
    (await head.from("followup_cases").select("id, kind, reached, term, reached_on, status, holds, done_at").eq("student_id", student).order("reached")).data!;

  beforeAll(async () => {
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-followup.xlsx", file_sha256: "0".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    registration = await as("registration@nvs-dev.test");
    inB7 = await add("1A");
    inB6 = await add("5A");
  });

  it("only the building's supervisor, counsellor, Head of Office and Principal read them; nobody else writes", async () => {
    expect((await head.rpc("log_contact", { p_student: inB7, p_data: contact })).error).toBeNull();
    await mark(inB7, schoolDays.slice(-3), "absent");
    for (const email of [null, "substitutions@nvs-dev.test", "reception@nvs-dev.test", "checker@nvs-dev.test", "nurse@nvs-dev.test", "registration@nvs-dev.test", "bus.collector@nvs-dev.test"]) {
      const c = email ? await as(email) : anon();
      for (const table of TABLES) {
        const { data, error } = await c.from(table).select("*").limit(1);
        expect(error !== null || (data ?? []).length === 0, `${email} ${table}`).toBe(true);
      }
      expect((await c.rpc("log_contact", { p_student: inB7, p_data: contact })).error, String(email)).not.toBeNull();
    }
    expect((await anon().rpc("call_progress", { p_date: today })).error).not.toBeNull();
    for (const email of [SUPERVISOR, COUNSELLOR, PRINCIPAL]) {
      const c = await as(email);
      expect((await c.from("parent_contacts").select("id").eq("student_id", inB7)).data!.length, email).toBe(1);
      expect((await c.from("followup_cases").select("id").eq("student_id", inB7)).data!.length, email).toBe(1);
    }
    const principal = await as(PRINCIPAL);
    expect((await principal.rpc("log_contact", { p_student: inB7, p_data: contact })).error?.message).toBe("not_authorised");
    const [c] = await cases(inB7);
    expect((await principal.rpc("add_case_action", { p_case: c.id, p_kind: "note", p_note: "x" })).error?.message).toBe("not_authorised");
  });

  it("a supervisor writes for their own building only; the day's cover may write in the covered building", async () => {
    const sup = await as(SUPERVISOR);
    expect((await sup.rpc("log_contact", { p_student: inB6, p_data: contact })).error?.message).toBe("not_authorised");
    // The test teacher covers Building 6 today (control engine test above).
    const cover = await as(TEACHER);
    const { data: id, error } = await cover.rpc("log_contact", { p_student: inB6, p_data: contact });
    expect(error).toBeNull();
    expect((await cover.rpc("log_contact", { p_student: inB7, p_data: contact })).error?.message).toBe("not_authorised");
    expect((await sup.from("parent_contacts").select("id").eq("id", id!)).data).toEqual([]);
    expect((await sup.rpc("cancel_contact", { p_id: id!, p_reason: "x" })).error?.message).toBe("not_authorised");
  });

  it("a contact is checked, cannot be rewritten, and is followed up or cancelled with a reason", async () => {
    const sup = await as(SUPERVISOR);
    const log = async (over: object) => (await sup.rpc("log_contact", { p_student: inB7, p_data: { ...contact, ...over } })).error?.message;
    expect(await log({ person: "" })).toBe("person_required");
    expect(await log({ given_reason: "", summary: "" })).toBe("summary_required");
    expect(await log({ summary: "Her number is 900112345" })).toBe("id_number");
    expect(await log({ followup_on: "2026-09-01" })).toBe("followup_passed");
    const { data: year } = await head.from("academic_years").select("id").eq("is_current", true).single();
    expect((await sup.from("parent_contacts").insert({ academic_year_id: year!.id, student_id: inB7, on_date: today, at_time: "08:00", direction: "outgoing", person: "X", channel: "phone", reason: "absence", outcome: "no_answer", by_counsellor: false })).error).not.toBeNull();

    const { data: id } = await sup.rpc("log_contact", { p_student: inB7, p_data: { ...contact, reason: "behaviour", action_needed: true } });
    const read = async () => (await sup.from("parent_contacts").select("summary, given_reason, status, followup_result, cancel_reason").eq("id", id!).single()).data!;
    await sup.from("parent_contacts").update({ given_reason: "Changed" }).eq("id", id!);
    await sup.from("parent_contacts").delete().eq("id", id!);
    expect(await read()).toMatchObject({ given_reason: "Invented fever", status: "open" });
    expect((await sup.rpc("update_contact", { p_id: id!, p_result: "", p_next: null, p_close: true })).error?.message).toBe("result_required");
    expect((await sup.rpc("update_contact", { p_id: id!, p_result: "Called again", p_next: today, p_close: false })).error).toBeNull();
    expect((await sup.rpc("update_contact", { p_id: id!, p_result: "Agreed", p_next: null, p_close: true })).error).toBeNull();
    expect(await read()).toMatchObject({ status: "closed", followup_result: `${today}: Called again\n${today}: Agreed` });
    expect((await sup.rpc("update_contact", { p_id: id!, p_result: "Again", p_next: null, p_close: true })).error?.message).toBe("already_closed");
    expect((await sup.rpc("cancel_contact", { p_id: id!, p_reason: "" })).error?.message).toBe("reason_required");
    expect((await sup.rpc("cancel_contact", { p_id: id!, p_reason: "Wrong pupil" })).error).toBeNull();
    expect((await read()).cancel_reason).toBe("Wrong pupil"); // still in the log
  });

  it("the third absence opens a case; supervisor and counsellor contact the parent; then it closes", async () => {
    const pupil = await add("1A");
    const days = schoolDays.slice(-6);
    await mark(pupil, days.slice(0, 2), "absent");
    expect(await cases(pupil)).toEqual([]);
    await mark(pupil, days.slice(2, 3), "absent");
    const [c] = await cases(pupil);
    expect(c).toMatchObject({ kind: "absence", reached: 3, term: 0, reached_on: days[2], status: "open", holds: true, done_at: null });

    const sup = await as(SUPERVISOR);
    const counsellor = await as(COUNSELLOR);
    const close = (client: Client) => client.rpc("close_case", { p_case: c.id, p_outcome: "Parent will send a note" });
    expect((await sup.rpc("log_contact", { p_student: pupil, p_data: { ...contact, outcome: "no_answer" } })).error).toBeNull();
    expect((await close(sup)).error?.message).toBe("contacts_missing");
    expect((await sup.rpc("log_contact", { p_student: pupil, p_data: contact })).error).toBeNull();
    expect((await close(sup)).error?.message).toBe("contacts_missing");
    expect((await counsellor.rpc("log_contact", { p_student: pupil, p_data: contact })).error).toBeNull();
    expect((await cases(pupil))[0].done_at).not.toBeNull();
    expect((await sup.from("followup_cases").update({ status: "closed" }).eq("id", c.id).select("id")).data ?? []).toEqual([]);
    expect((await close(sup)).error).toBeNull();
    expect((await cases(pupil))[0].status).toBe("closed");
    expect((await close(sup)).error?.message).toBe("case_not_open");
  });

  it("a corrected mark withdraws an untouched case; one with actions stays open with a note; the limit can be reached again", async () => {
    const days = schoolDays.slice(-4);
    const untouched = await add("1A");
    const touched = await add("1A");
    for (const p of [untouched, touched]) await mark(p, days.slice(0, 3), "absent");
    const [t] = await cases(touched);
    expect((await head.rpc("add_case_action", { p_case: t.id, p_kind: "verbal_warning", p_note: null })).error).toBeNull();
    for (const p of [untouched, touched]) await mark(p, days.slice(1, 2), "excused");
    expect((await cases(untouched))[0]).toMatchObject({ status: "withdrawn", holds: false });
    expect((await cases(touched))[0]).toMatchObject({ status: "open", holds: false });
    await mark(untouched, days.slice(3, 4), "absent");
    expect(await cases(untouched)).toMatchObject([{ kind: "absence", reached: 3, reached_on: days[3], status: "open", holds: true }]);
  });

  it("the database opens the same cases as the unit-tested rules", async () => {
    const pupil = await add("1A");
    const days = schoolDays.slice(-22);
    await mark(pupil, days.slice(0, 11), "absent");
    await mark(pupil, days.slice(11), "excused");
    const marks = days.map((date, i) => ({ date, status: i < 11 ? "absent" : "excused" }));
    const key = (c: { kind: string; reached: number; term: number; on: string }) => `${c.kind}${c.reached}/${c.term}@${c.on}`;
    const expected = casesDue(marks, limitsFrom(setup!.targets), setup!.year.t2Start).map((c) => key({ ...c, on: c.reachedOn }));
    expect(expected).toHaveLength(7); // 3, 5, 7; 4, 7, 11; 10
    expect((await cases(pupil)).map((c) => key({ ...c, on: c.reached_on })).sort()).toEqual(expected.sort());
  });
});

describe("timetable and lesson attendance", () => {
  const T1 = "teacher@nvs-dev.test";
  const T2 = "teacher.two@nvs-dev.test";
  const COUNSELLOR = "counsellor.b7@nvs-dev.test";
  const PRINCIPAL = "principal@nvs-dev.test";
  const READABLE = ["departments", "department_heads", "subjects", "teachers", "timetables", "timetable_lessons", "timetable_lesson_teachers"] as const;
  const PRIVATE = ["timetable_import_batches", "lesson_group_members", "lesson_covers", "lesson_registers", "lesson_entries", "lesson_checks"] as const;
  const bahrain = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", timeStyle: "short" }).format(new Date(ms));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  // Period 8 runs now; its groups belong to this run, so earlier runs of the day do not matter.
  const start = bahrain(Date.now() - 10 * 60_000);
  const end = bahrain(Date.now() + 60 * 60_000) > start ? bahrain(Date.now() + 60 * 60_000) : "23:59";
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today, { start, end })));
  const RUN = Date.now().toString(36).toUpperCase();
  const [G1, G2] = [`A${RUN}`, `B${RUN}`];
  const lesson = (group: string) => ({ p_class: "1A", p_period: 8, p_group: group });
  let yearId = "";
  let one: Client; // teacher of group 1
  let two: Client; // teacher of group 2
  let sup: Client;
  const pupil: Record<"missing" | "away" | "late" | "other", string> = { missing: "", away: "", late: "", other: "" };

  const morning = (student: string, status: string) =>
    head.rpc("save_register", { p_class: "1A", p_date: today, p_entries: [{ student, status, reason: "" }], p_complete: true, p_change_reason: "RLS test" });
  const save = (c: Client, group: string, entries: object[] = [], reason: string | null = null) =>
    c.rpc("save_lesson", { ...lesson(group), p_entries: entries as Json, p_reason: reason });
  const checks = async (student: string) =>
    (await head.from("lesson_checks").select("id, kind, result, withdrawn_at").eq("student_id", student).order("opened_at")).data!;

  beforeAll(async () => {
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-lessons.xlsx", file_sha256: "0".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    yearId = (await head.from("academic_years").select("id").eq("is_current", true).single()).data!.id;
    const registration = await as("registration@nvs-dev.test");
    for (const name of Object.keys(pupil) as (keyof typeof pupil)[]) {
      const { data: no, error } = await registration.rpc("save_student", {
        p_student_no: null,
        p_data: { nameEn: `RLS Lesson ${name} ${RUN}`, nameAr: "طالب اختبار الحصص", classCode: "1A", bus: false, status: "enrolled", guardians: [] },
      });
      expect(error).toBeNull();
      pupil[name] = (await head.from("students").select("id").eq("student_no", no as string).single()).data!.id;
    }
    one = await as(T1);
    two = await as(T2);
    sup = await as(SUPERVISOR);
  });

  const upload = (c: Client, over: object = {}) =>
    c.from("timetable_import_batches").insert({
      academic_year_id: yearId, file_name: "rls.xlsx", file_sha256: "0".repeat(64), source: "workbook", valid_from: today, has_errors: false, issues: [],
      data: [
        { classCode: "1A", weekday, period: 8, group: G1, subjectCode: "BIO", room: null, teachers: [T1] },
        { classCode: "1A", weekday, period: 8, group: G2, subjectCode: "CHEM", room: "R2", teachers: [T2] },
        { classCode: "5A", weekday, period: 8, group: "", subjectCode: "MATH", room: null, teachers: [] },
      ],
      ...over,
    }).select("id").single();

  it("only timetable managers upload and apply; a file with errors cannot be applied", async () => {
    for (const email of [T1, SUPERVISOR, "reception@nvs-dev.test"]) {
      const c = await as(email);
      expect((await upload(c)).error, email).not.toBeNull();
      expect((await c.from("timetable_import_batches").select("id").limit(1)).data ?? [], email).toEqual([]);
      expect((await c.rpc("teacher_directory")).error?.message, email).toBe("not_authorised");
    }
    const wrong = await upload(head, { has_errors: true, data: null });
    expect((await head.rpc("apply_timetable", { p_batch: wrong.data!.id })).error?.message).toBe("batch_has_errors");
    const { data, error } = await upload(head);
    expect(error).toBeNull();
    expect((await sup.rpc("apply_timetable", { p_batch: data!.id })).error?.message).toBe("not_authorised");
    const applied = await head.rpc("apply_timetable", { p_batch: data!.id });
    expect(applied.error).toBeNull();
    expect(applied.data).toMatchObject({ lessons: 3, classes: 2, teachers: 2 });
    expect((await head.rpc("apply_timetable", { p_batch: data!.id })).error?.message).toBe("batch_already_applied");
  });

  it("signed-out visitors read nothing; nobody writes a table directly", async () => {
    for (const table of [...READABLE, ...PRIVATE]) {
      const { data, error } = await anon().from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    expect((await anon().rpc("lessons_on", { p_date: today })).error).not.toBeNull();
    expect((await anon().rpc("save_lesson", { ...lesson(G1), p_entries: [], p_reason: null })).error).not.toBeNull();
    const row = { academic_year_id: yearId, on_date: today, class_code: "1A", period: 8, group_code: G1, subject_code: "BIO" };
    expect((await one.from("lesson_registers").insert(row as never)).error).not.toBeNull();
    expect((await head.from("lesson_registers").insert(row as never)).error).not.toBeNull();
    expect((await one.from("timetables").insert({ academic_year_id: yearId, valid_from: today, source: "asc", file_name: "x" } as never)).error).not.toBeNull();
  });

  it("the teacher chooses the group once; a student moves between parallel groups", async () => {
    expect((await save(one, G1)).error?.message).toBe("group_empty");
    expect((await two.rpc("save_lesson_group", { ...lesson(G1), p_students: [pupil.other] })).error?.message).toBe("not_authorised");
    expect((await one.rpc("save_lesson_group", { ...lesson(G1), p_students: [] })).error?.message).toBe("group_empty");
    expect((await one.rpc("save_lesson_group", { ...lesson(G1), p_students: Object.values(pupil) })).error).toBeNull();
    expect((await two.rpc("save_lesson_group", { ...lesson(G2), p_students: [pupil.other] })).error).toBeNull();
    const { data } = await one.rpc("lesson_roster", { p_date: today, ...lesson(G1) });
    const of = (id: string) => data!.find((r) => r.student_id === id)!;
    expect([of(pupil.late).in_group, of(pupil.other).in_group, of(pupil.other).other_group]).toEqual([true, false, G2]);
    // Names and marks only.
    expect(Object.keys(data![0]).filter((k) => /phone|guardian|document/.test(k))).toEqual([]);
  });

  it("a teacher sees and records only their own lessons", async () => {
    const { data } = await one.rpc("lessons_on", { p_date: today });
    const mine = data!.filter((l) => l.class_code === "1A");
    expect(mine.map((l) => [l.group_code, l.mine, l.visible])).toEqual([[G1, true, true], [G2, false, false]]);
    expect((await one.rpc("lesson_roster", { p_date: today, ...lesson(G2) })).error?.message).toBe("not_authorised");
    expect((await save(one, G2)).error?.message).toBe("not_authorised");
    expect((await save(sup, G1)).error?.message).toBe("not_authorised"); // reads, does not record
    expect((await save(head, G1)).error?.message).toBe("not_authorised");
    expect((await sup.rpc("lesson_roster", { p_date: today, ...lesson(G1) })).error).toBeNull();
    expect((await sup.rpc("lesson_roster", { p_date: today, p_class: "5A", p_period: 8, p_group: "" })).error?.message).toBe("not_authorised");
    expect((await one.from("students").select("id").eq("id", pupil.late)).data ?? []).toEqual([]);
    // Teacher one covers Building 6 today (control engine test above) and reads its parents in that role;
    // a teacher without cover reads no students, parents or contacts at all.
    expect((await one.from("student_guardians").select("student_id").in("student_id", Object.values(pupil))).data ?? []).toEqual([]);
    for (const table of ["students", "guardians", "student_guardians", "attendance_entries", "absence_documents", "parent_contacts"] as const) {
      expect((await two.from(table).select("*").limit(1)).data ?? [], table).toEqual([]);
    }
  });

  it("saving: morning absences carry over, minutes are kept within the lesson, one check for the missing student", async () => {
    expect((await morning(pupil.away, "absent")).error).toBeNull();
    const official = async () =>
      (await head.from("attendance_entries").select("student_id, status, updated_at, attendance_registers!inner(on_date)").in("student_id", Object.values(pupil)).eq("attendance_registers.on_date", today).order("student_id")).data;
    const before = await official();
    expect((await save(one, G1, [{ student: pupil.other, status: "absent", minutes: null, reason: "" }])).error?.message).toBe("student_not_in_class");
    expect((await save(one, G1, [{ student: pupil.late, status: "late", minutes: null, reason: "" }])).error?.message).toBe("minutes_invalid");
    const { error } = await save(one, G1, [
      { student: pupil.missing, status: "absent", minutes: null, reason: "" },
      { student: pupil.late, status: "late", minutes: 500, reason: "Invented: with the nurse" },
    ]);
    expect(error).toBeNull();
    const { data } = await one.rpc("lesson_roster", { p_date: today, ...lesson(G1) });
    const of = (id: string) => data!.find((r) => r.student_id === id)!;
    expect(of(pupil.away)).toMatchObject({ status: "absent", morning: "absent" });
    expect(of(pupil.late).status).toBe("late");
    expect(of(pupil.late).minutes_late).toBeGreaterThanOrEqual(10);
    expect(of(pupil.late).minutes_late).toBeLessThanOrEqual(15);
    expect(await checks(pupil.missing)).toMatchObject([{ kind: "missing", result: null, withdrawn_at: null }]);
    expect([...(await checks(pupil.away)), ...(await checks(pupil.late))]).toEqual([]);
    expect(await official()).toEqual(before); // the official morning register is untouched
  });

  it("checks: read by the building's staff only, results recorded by supervisor, counsellor or Head of Office", async () => {
    const [k] = await checks(pupil.missing);
    for (const email of [T1, T2, "reception@nvs-dev.test", "nurse@nvs-dev.test"]) {
      const c = await as(email);
      expect((await c.from("lesson_checks").select("id").eq("id", k.id)).data ?? [], email).toEqual([]);
      expect((await c.rpc("record_lesson_check", { p_check: k.id, p_result: "clinic", p_note: null })).error, email).not.toBeNull();
    }
    for (const email of [SUPERVISOR, COUNSELLOR, PRINCIPAL]) {
      expect((await (await as(email)).from("lesson_checks").select("id").eq("id", k.id)).data, email).toHaveLength(1);
    }
    expect((await (await as(PRINCIPAL)).rpc("record_lesson_check", { p_check: k.id, p_result: "clinic", p_note: null })).error?.message).toBe("not_authorised");
    expect((await sup.rpc("record_lesson_check", { p_check: k.id, p_result: "lesson_wrong", p_note: null })).error?.message).toBe("result_invalid");
    expect((await sup.rpc("record_lesson_check", { p_check: k.id, p_result: "clinic", p_note: "Invented" })).error).toBeNull();
    expect((await (await as(COUNSELLOR)).rpc("record_lesson_check", { p_check: k.id, p_result: "not_found", p_note: null })).error).toBeNull();
    expect((await checks(pupil.missing))[0].result).toBe("not_found");
  });

  it("a student absent in the morning but in the lesson: the register is checked, and correcting it closes the check", async () => {
    expect((await save(one, G1, [{ student: pupil.away, status: "present", minutes: null, reason: "" }])).error).toBeNull();
    expect(await checks(pupil.away)).toMatchObject([{ kind: "register", result: null, withdrawn_at: null }]);
    expect((await morning(pupil.away, "present")).error).toBeNull();
    expect((await checks(pupil.away))[0].withdrawn_at).not.toBeNull();
    expect((await sup.rpc("record_lesson_check", { p_check: (await checks(pupil.away))[0].id, p_result: "lesson_wrong", p_note: null })).error?.message).toBe("check_withdrawn");
  });

  it("cover: one lesson on that day, recorded with the name; opened by mistake it can be removed until it is used", async () => {
    expect((await sup.rpc("start_cover", lesson(G2))).error?.message).toBe("not_authorised"); // not a teacher
    expect((await one.rpc("start_cover", { p_class: "1A", p_period: 3, p_group: "X" })).error?.message).toBe("lesson_unknown");
    expect((await one.rpc("start_cover", lesson(G2))).error).toBeNull();
    expect((await one.rpc("cancel_cover", lesson(G2))).error).toBeNull();
    expect((await save(one, G2)).error?.message).toBe("not_authorised");
    expect((await one.rpc("start_cover", lesson(G2))).error).toBeNull();
    expect((await one.rpc("save_lesson_group", { ...lesson(G2), p_students: [pupil.late] })).error?.message).toBe("not_authorised");
    expect((await save(one, G2)).error).toBeNull();
    expect((await one.rpc("cancel_cover", lesson(G2))).error?.message).toBe("lesson_saved");
    const { data } = await head.from("lesson_registers").select("is_cover").eq("group_code", G2).single();
    expect(data!.is_cover).toBe(true);
    const { data: seen } = await two.rpc("lessons_on", { p_date: today });
    expect(seen!.find((l) => l.group_code === G2)!.covers_en).toEqual(["Test Teacher"]);
  });

  it("the database compares lessons with the morning register as the unit-tested rule does", async () => {
    const at = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const cases = [true, false].flatMap((complete) =>
      [null, "present", "absent", "excused", "late", "left_early"].flatMap((status) =>
        (["present", "absent", "late"] as const).flatMap((mark) => [true, false].map((left) => ({ complete, status, mark, left, arrivedAt: status === "late" ? 480 : null })))),
    );
    cases.push(...([455, 470] as const).map((arrivedAt) => ({ complete: true, status: "late", mark: "absent" as const, left: false, arrivedAt })));
    const results = await Promise.all(cases.map((c) =>
      one.rpc("lesson_check_kind", { p_complete: c.complete, p_morning: c.status, p_arrived: c.arrivedAt === null ? null : at(c.arrivedAt), p_lesson: c.mark, p_start: at(460), p_left: c.left })));
    for (const [i, c] of cases.entries()) {
      expect(results[i].error).toBeNull();
      expect(results[i].data, JSON.stringify(c)).toBe(checkKind({ complete: c.complete, status: c.status, arrivedAt: c.arrivedAt }, c.mark, 460, c.left));
    }
  });
});

// Needs supabase/dev/test-helpers.sql on the development project: past weeks cannot be made through the app.
describe("lessons not recorded, warnings, subject absence and lateness marks", () => {
  const TEACHER = "teacher@nvs-dev.test";
  const TWO = "teacher.two@nvs-dev.test";
  const HOD = "hod.math@nvs-dev.test";
  const VP = "vice.principal@nvs-dev.test";
  const PRINCIPAL = "principal@nvs-dev.test";
  const HR = "hr.head@nvs-dev.test";
  const OFFICER = "substitutions@nvs-dev.test";
  const TABLES = ["teacher_absences", "lesson_days_closed", "missed_lessons", "missed_lesson_staff", "duty_warnings", "staff_notices", "mark_deductions"] as const;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
  const week = (n: number) => shiftWeek(weekStart(today, setup!.year.weekendDays), -n);
  const dev = (c: Client, fn: string, args: object = {}) => c.rpc(fn as never, args as never) as unknown as Promise<{ error: { message: string } | null }>;
  const missed = async (teacher: string, weeksAgo: number, n: number, cls = "1A", subject = "MATH") =>
    expect((await dev(head, "dev_missed_week", { p_teacher: teacher, p_week: week(weeksAgo), p_lessons: n, p_class: cls, p_subject: subject })).error).toBeNull();
  const warnings = async (email: string) => (await (await as(email)).rpc("warning_list", {})).data ?? [];
  const reply = async (email: string, id: string) => (await (await as(email)).rpc("reply_warning", { p_id: id, p_text: "Invented reply" })).error?.message;
  const outcome = async (email: string, id: string, o: string) =>
    (await (await as(email)).rpc("record_warning_outcome", { p_id: id, p_outcome: o, p_text: "Invented text" })).error?.message;
  const notices = async (email: string) => ((await (await as(email)).from("staff_notices").select("kind")).data ?? []).map((n) => n.kind).sort();

  beforeAll(async () => {
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-follow-up.xlsx", file_sha256: "0".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    expect((await dev(head, "dev_clear_follow_up")).error).toBeNull();
  });
  afterAll(async () => {
    await dev(head, "dev_clear_follow_up");
  });

  it("signed-out visitors read nothing; nobody writes a table directly or runs the job", async () => {
    for (const table of TABLES) {
      const { data, error } = await anon().from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
      expect((await head.from(table).insert({} as never)).error?.code, table).toBe("42501");
    }
    expect((await anon().rpc("warning_list", {})).error).not.toBeNull();
    expect((await dev(anon(), "dev_clear_follow_up")).error).not.toBeNull();
    expect((await dev(head, "close_lessons")).error).not.toBeNull();
  });

  it("two lessons in a week give no warning, three give level 1 to the head of department with a copy to the vice principal", async () => {
    await missed(TEACHER, 9, 2);
    expect(await warnings(TEACHER)).toEqual([]);
    await missed(TEACHER, 8, 3);
    const [w] = await warnings(TEACHER);
    expect(w).toMatchObject({ level: 1, lessons: 3, issuer_role: "HOD", week_start: week(8), mine: true, acts: false, cancels: false });
    expect(await notices(TEACHER)).toEqual(["warning"]);
    expect(await notices(HOD)).toEqual(expect.arrayContaining(["warning_issued", "week_department"]));
    expect(await notices(VP)).toContain("warning_copy");
    expect(await notices(HEAD)).toContain("week_school");
    for (const email of [HOD, VP, PRINCIPAL, HEAD]) expect((await warnings(email)).map((x) => x.id), email).toEqual([w.id]);
    // HR keeps every level of every member of staff (decision of 16 Dec 2026), with the lessons but no student names.
    expect((await warnings(HR)).map((x) => x.id)).toEqual([w.id]);
    expect((await (await as(HR)).rpc("warning_lessons", { p_id: w.id })).data).toHaveLength(3);
    for (const email of [TWO, SUPERVISOR, OFFICER, "reception@nvs-dev.test"]) {
      expect(await warnings(email), email).toEqual([]);
      const c = await as(email);
      expect((await c.from("duty_warnings").select("id")).data ?? [], email).toEqual([]);
      expect((await c.rpc("warning_lessons", { p_id: w.id })).error?.message, email).toBe("not_authorised");
    }
    expect((await (await as(HOD)).rpc("warning_lessons", { p_id: w.id })).data).toHaveLength(3);
    // The reply comes first, only from the teacher; only the issuing post decides.
    expect(await outcome(HOD, w.id, "reviewed")).toBe("reply_missing");
    expect(await reply(HOD, w.id)).toBe("not_authorised");
    expect(await reply(TEACHER, w.id)).toBeUndefined();
    expect(await outcome(VP, w.id, "reviewed")).toBe("not_authorised");
    expect(await outcome(TEACHER, w.id, "reviewed")).toBe("not_authorised");
    expect(await outcome(HOD, w.id, "hr_referral")).toBe("outcome_invalid");
    expect(await outcome(HOD, w.id, "reviewed")).toBeUndefined();
    expect(await reply(TEACHER, w.id)).toBe("warning_closed");
  });

  it("levels 2 to 4: vice principal, Principal, then HR, where a referral and level 4 open an HR case", async () => {
    await missed(TEACHER, 7, 3);
    const [two] = await warnings(TEACHER);
    expect(two).toMatchObject({ level: 2, issuer_role: "VICE_PRINCIPAL", earlier: 1 });
    expect(await reply(TEACHER, two.id)).toBeUndefined();
    expect(await outcome(HOD, two.id, "follow_up")).toBe("not_authorised");
    expect(await outcome(VP, two.id, "follow_up")).toBeUndefined();

    await missed(TEACHER, 6, 4);
    const [three] = await warnings(TEACHER);
    expect(three).toMatchObject({ level: 3, lessons: 4, issuer_role: "PRINCIPAL" });
    expect((await warnings(HR)).map((w) => w.level)).toEqual([3, 2, 1]);
    const hr = await as(HR);
    expect((await hr.rpc("record_hr_action", { p_id: three.id, p_text: "Invented" })).error?.message).toBe("not_authorised"); // not referred yet
    expect(await outcome(HEAD, three.id, "hr_referral")).toBe("not_authorised");
    expect(await outcome(PRINCIPAL, three.id, "hr_referral")).toBeUndefined();
    expect(await notices(HR)).toEqual(["hr_case", "warning_hr"]);
    // HR now acts through the steps of the case, not a free text.
    expect((await hr.rpc("record_hr_action", { p_id: three.id, p_text: "Invented" })).error?.message).toBe("hr_case");
    expect((await warnings(HR)).find((w) => w.id === three.id)?.case_id).not.toBeNull();

    await missed(TEACHER, 5, 3);
    const [four] = await warnings(TEACHER);
    expect(four).toMatchObject({ level: 4, issuer_role: "HR_HEAD" });
    expect(await outcome(PRINCIPAL, four.id, "written_warning")).toBe("not_authorised");
    expect((await warnings(HR)).map((w) => w.level)).toEqual([4, 3, 2, 1]);
    expect((await warnings(HR))[0].case_id).not.toBeNull();
  });

  it("a cancelled warning needs a reason, stays visible and does not count", async () => {
    const cancel = async (email: string, id: string, reason: string) => (await (await as(email)).rpc("cancel_warning", { p_id: id, p_reason: reason })).error?.message;
    const [four] = await warnings(TEACHER);
    for (const email of [TEACHER, VP, HOD, SUPERVISOR]) expect(await cancel(email, four.id, "Invented"), email).toBe("not_authorised");
    expect(await cancel(HEAD, four.id, " ")).toBe("reason_required");
    expect(await cancel(HEAD, four.id, "Invented: the system was down")).toBeUndefined();
    expect(await cancel(PRINCIPAL, four.id, "Invented")).toBe("warning_cancelled");
    expect((await (await as(HR)).rpc("record_hr_action", { p_id: four.id, p_text: "Invented" })).error?.message).toBe("hr_case");
    // Cancelling the escalation withdrew its case, before any decision.
    expect((await (await as(HR)).rpc("hr_case_list", { p_archive: true })).data?.map((c) => c.warning_id)).toContain(four.id);
    await missed(TEACHER, 4, 3);
    const rows = await warnings(TEACHER);
    expect(rows.map((w) => [w.level, w.cancelled_at !== null])).toEqual([[4, false], [4, true], [3, false], [2, false], [1, false]]);
  });

  it("a head of department, and a department without a head, go to the vice principal", async () => {
    await missed(HOD, 8, 3, "5A");
    expect((await warnings(HOD)).filter((w) => w.mine)).toMatchObject([{ level: 1, issuer_role: "VICE_PRINCIPAL" }]);
    const own = (await warnings(HOD)).find((w) => w.mine)!;
    expect([own.acts, own.cancels]).toEqual([false, false]);
    await missed(TWO, 3, 3, "1A", "BIO");
    expect(await warnings(TWO)).toMatchObject([{ level: 1, issuer_role: "VICE_PRINCIPAL" }]);
    expect((await warnings(HOD)).some((w) => w.department_code === "SCI")).toBe(false);
  });

  it("the list of lessons: own, department or building only", async () => {
    const list = async (email: string) => (await (await as(email)).rpc("missed_list", { p_from: week(9), p_to: today })).data ?? [];
    expect((await list(TWO)).every((r) => r.mine)).toBe(true);
    expect(await list(TWO)).toHaveLength(3);
    expect(new Set((await list(HOD)).map((r) => r.department_code))).toEqual(new Set(["MATH"]));
    expect(new Set((await list(SUPERVISOR)).map((r) => r.building_code))).toEqual(new Set(["B7"]));
    expect(new Set((await list(VP)).map((r) => r.department_code))).toEqual(new Set(["MATH", "SCI"]));
    expect(await list("reception@nvs-dev.test")).toEqual([]);
    expect(await list(HR)).toEqual([]);
  });

  it("teacher absences: recorded by the substitutions officer, and the day's lessons are excused", async () => {
    const officer = await as(OFFICER);
    const day = datesBetween(week(3), today).find((d) => isTeachingDay(d, setup!))!;
    const teacher = (await officer.rpc("teacher_list")).data!.find((t) => t.name_en === "Test Teacher Two")!.staff_id;
    const args = { p_staff: teacher, p_from: day, p_to: day, p_reason: "Invented: sick" };
    for (const email of [TEACHER, SUPERVISOR, HOD]) expect((await (await as(email)).rpc("record_teacher_absence", args)).error?.message, email).toBe("not_authorised");
    expect((await officer.rpc("record_teacher_absence", { ...args, p_reason: "" })).error?.message).toBe("reason_required");
    expect((await officer.rpc("record_teacher_absence", { ...args, p_to: week(5) })).error?.message).toBe("dates_invalid");
    expect((await officer.rpc("record_teacher_absence", args)).data).toBe(1);
    expect((await officer.rpc("record_teacher_absence", args)).error?.message).toBe("no_days");
    expect((await warnings(TWO))[0].now_excused).toBe(1);
    const { data: own } = await (await as(TWO)).from("teacher_absences").select("id");
    expect(own).toHaveLength(1);
    expect((await (await as(TEACHER)).from("teacher_absences").select("id")).data ?? []).toEqual([]);
    expect((await officer.rpc("remove_teacher_absence", { p_id: own![0].id })).error).toBeNull();
    expect((await warnings(TWO))[0].now_excused).toBe(0);
  });

  it("notices are private to one person", async () => {
    const two = await as(TWO);
    const { data } = await two.from("staff_notices").select("id, staff_id");
    expect(new Set(data!.map((n) => n.staff_id)).size).toBe(1);
    expect((await head.rpc("acknowledge_notice", { p_id: data![0].id })).error?.message).toBe("not_found");
    expect((await two.rpc("see_notices")).error).toBeNull();
    expect((await two.rpc("acknowledge_notice", { p_id: data![0].id })).error).toBeNull();
    const { data: after } = await two.from("staff_notices").select("seen_at, acknowledged_at").eq("id", data![0].id).single();
    expect([after!.seen_at, after!.acknowledged_at]).not.toContain(null);
  });

  it("lateness marks count only after the head of department and the vice principal both approve", async () => {
    const run = Date.now().toString(36).toUpperCase();
    const { data: no } = await (await as("registration@nvs-dev.test")).rpc("save_student", {
      p_student_no: null,
      p_data: { nameEn: `RLS Marks ${run}`, nameAr: "طالب اختبار الدرجات", classCode: "1A", bus: false, status: "enrolled", guardians: [] },
    });
    expect((await dev(head, "dev_lates", { p_student_no: no, p_subject: "MATH", p_until: shiftWeek(today, -1), p_count: 5 })).error).toBeNull();
    const rows = async (email: string) => ((await (await as(email)).rpc("deduction_list")).data ?? []).filter((r) => r.student_no === no);
    const decide = async (email: string, ids: string[], approve: boolean, reason: string | null = null) =>
      (await (await as(email)).rpc("decide_deductions", { p_ids: ids, p_approve: approve, p_reason: reason as never })).error?.message;
    const list = await rows(HOD);
    expect(list.map((r) => [r.number, Number(r.marks), r.as_head, r.as_senior])).toEqual([[3, 0.25, true, false], [4, 0.25, true, false], [5, 0.25, true, false]]);
    for (const email of [TEACHER, SUPERVISOR, HR]) expect((await (await as(email)).rpc("deduction_list")).error?.message, email).toBe("not_authorised");
    const [a, b] = list.map((r) => r.id);
    for (const email of [PRINCIPAL, HEAD, TEACHER]) expect(await decide(email, [a], true), email).toBe("not_authorised");
    expect(await decide(HOD, [a, b], true)).toBeUndefined();
    expect((await rows(HEAD))[0]).toMatchObject({ head_ok: true, senior_ok: null });
    expect(await decide(VP, [b], false)).toBe("reason_required");
    expect(await decide(VP, [a], true)).toBeUndefined();
    expect(await decide(VP, [b], false, "Invented: the bus was late")).toBeUndefined();
    expect(await decide(HOD, [a], false, "Invented")).toBe("already_decided");
    expect((await rows(PRINCIPAL)).map((r) => [r.head_ok, r.senior_ok])).toEqual([[true, true], [true, false], [null, null]]);

    const counts = await (await as(SUPERVISOR)).rpc("subject_attendance", { p_building: "B7", p_student: no! });
    expect(counts.data).toMatchObject([{ subject_code: "MATH", late: 5, unexcused: 0, excused: 0 }]);
    expect((await (await as(SUPERVISOR)).rpc("subject_attendance", { p_building: "B6" })).error?.message).toBe("not_authorised");
    expect((await (await as(TEACHER)).rpc("subject_attendance", { p_building: "B7" })).error?.message).toBe("not_authorised");
  });

  it("the database counts an absence per subject as the unit-tested rule does", async () => {
    const cases = [null, "present", "absent", "excused", "late", "left_early"].flatMap((morning) =>
      [null, "present", "absent", "late"].flatMap((lesson) =>
        [null, "in_class", "clinic", "counsellor", "activity", "left", "truant", "not_found"].flatMap((result) => [true, false].map((left) => ({ morning, lesson, result, left })))));
    for (let i = 0; i < cases.length; i += 48) {
      const part = cases.slice(i, i + 48);
      const results = await Promise.all(part.map((c) => head.rpc("subject_absence", { p_morning: c.morning, p_lesson: c.lesson, p_result: c.result, p_left: c.left } as never)));
      for (const [k, c] of part.entries()) {
        expect(results[k].error).toBeNull();
        expect(results[k].data ?? null, JSON.stringify(c)).toBe(subjectAbsence(c));
      }
    }
  });
});

describe("signatures, acknowledgements and the sealed log", () => {
  const OFFICER = "registration@nvs-dev.test";
  const HR = "hr.head@nvs-dev.test";
  const TEACHER = "teacher@nvs-dev.test";
  const COUNSELLOR = "counsellor.b7@nvs-dev.test";
  const dev = (fn: string, args: object = {}) => head.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>;
  const png = (name: string) => Buffer.from(inventedSignature(name)).toString("base64");
  const codes = async (c: Client) => (await c.from("acknowledgement_texts").select("code, version").eq("required", true)).data!.map((t) => `${t.code}:${t.version}`);

  it("signed-out visitors read nothing; nobody reads, writes or changes the evidence directly", async () => {
    // The pictures are left out of the generated types: the app never reads that table.
    const pictures = "staff_signatures" as "audit_seals";
    for (const table of [pictures, "acknowledgement_texts", "acknowledgements", "audit_seals"] as const) {
      expect((await anon().from(table).select("*").limit(1)).data ?? [], table).toEqual([]);
      expect((await head.from(table).insert({} as never)).error, table).not.toBeNull();
    }
    for (const c of [head, await as(HR), await as(ADMIN)]) expect((await c.from(pictures).select("id")).data ?? []).toEqual([]);
    expect((await anon().rpc("signature_state")).error).not.toBeNull();
    const { data: entry } = await head.from("audit_log").select("id").order("id", { ascending: false }).limit(1).single();
    expect((await head.from("audit_log").update({ reason: "changed" }).eq("id", entry!.id)).error).not.toBeNull();
    expect((await head.from("audit_log").delete().eq("id", entry!.id)).error).not.toBeNull();
    for (const fn of ["seal_audit", "sign_entry"]) expect((await dev(fn)).error, fn).not.toBeNull();
  });

  it("without a signature and every text accepted, nothing can be saved", async () => {
    expect((await dev("dev_reset_signature", { p_email: OFFICER })).error).toBeNull();
    const c = anon();
    expect((await c.auth.signInWithPassword({ email: OFFICER, password })).error).toBeNull();
    const save = async () =>
      (await c.rpc("save_student", { p_student_no: null, p_data: { nameEn: `RLS Unsigned ${Date.now().toString(36)}`, nameAr: "طالب اختبار التوقيع", classCode: "1A", bus: false, status: "enrolled", guardians: [] } })).error?.message;
    expect(await save()).toBe("signature_required");
    expect((await c.rpc("signature_state")).data![0]).toMatchObject({ has_signature: false });
    const texts = await codes(c);
    const up = (image: string | null, method: string | null, list: string[]) => c.rpc("sign_up", { p_image: image, p_method: method, p_texts: list, p_language: "ar" });
    expect((await up(null, null, texts)).error?.message).toBe("signature_missing");
    expect((await up(png(OFFICER), "drawn", texts.slice(1))).error?.message).toBe("texts_required");
    expect((await up(Buffer.from("<svg onload=alert(1)>".repeat(9)).toString("base64"), "drawn", texts)).error?.message).toBe("image_type");
    expect((await up(Buffer.concat([Buffer.from(inventedSignature(OFFICER)), Buffer.alloc(204_800)]).toString("base64"), "photo", texts)).error?.message).toBe("image_size");
    expect((await c.rpc("signature_state")).data![0]).toMatchObject({ has_signature: false });
    expect((await up(png(OFFICER), "drawn", texts)).error).toBeNull();
    expect((await c.rpc("signature_state")).data![0]).toMatchObject({ has_signature: true, due: [] });
    expect(await save()).toBeUndefined();
    expect((await c.rpc("my_signature")).data![0]).toMatchObject({ method: "drawn", earlier: 0 });
    // Replaced: the earlier picture stays for earlier records.
    expect((await up(png("Another"), "photo", [])).error).toBeNull();
    expect((await c.rpc("my_signature")).data![0]).toMatchObject({ method: "photo", earlier: 1 });
    const { data: mine } = await c.from("acknowledgements").select("staff_id, language");
    expect(new Set(mine!.map((a) => a.staff_id)).size).toBe(1);
    expect(mine!.every((a) => a.language === "ar")).toBe(true);
  });

  it("a person's change is signed, shown only to those who may read the record, and found by its check code", async () => {
    const supervisor = await as(SUPERVISOR);
    const { data: log } = await head.from("audit_log").select("id, entity, entity_id, signature_id, row_hash, actor_staff_id").eq("entity", "parent_contacts").not("signature_id", "is", null).order("id", { ascending: false }).limit(1).maybeSingle();
    expect(log, "a signed contact from the tests above").not.toBeNull();
    const ids = [log!.entity_id!];
    const { data: seen } = await supervisor.rpc("record_signatures", { p_entity: "parent_contacts", p_ids: ids });
    const row = seen!.at(-1)!;
    expect(row).toMatchObject({ staff_id: log!.actor_staff_id, signature_id: log!.signature_id });
    expect(seen![0].image).toBeTruthy();
    for (const email of [TEACHER, HR, "nurse@nvs-dev.test"]) {
      expect((await (await as(email)).rpc("record_signatures", { p_entity: "parent_contacts", p_ids: ids })).data ?? [], email).toEqual([]);
    }
    expect((await (await as(COUNSELLOR)).rpc("record_signatures", { p_entity: "parent_contacts", p_ids: ids })).data).not.toEqual([]);
    // Records outside the list give nothing.
    expect((await head.rpc("record_signatures", { p_entity: "staff", p_ids: [log!.actor_staff_id!] })).data).toEqual([]);
    const hr = await as(HR);
    expect((await hr.rpc("check_code", { p_code: row.code.toLowerCase() })).data).toMatchObject([{ entity: "parent_contacts", unchanged: true }]);
    expect((await hr.rpc("check_code", { p_code: `${row.code.split("-")[0]}-00000000` })).data).toEqual([]);
    expect((await supervisor.rpc("check_code", { p_code: row.code })).error?.message).toBe("not_authorised");
    expect((await supervisor.rpc("check_seals", {})).error?.message).toBe("not_authorised");
    expect((await supervisor.rpc("signature_overview")).error?.message).toBe("not_authorised");
    expect((await hr.rpc("signature_overview")).data!.length).toBeGreaterThan(10);
  });

  it("what the app makes by itself carries no signature; reading is not signed", async () => {
    const { data: views } = await head.from("audit_log").select("signature_id").in("action", ["view", "sign_in", "sign_out"]).limit(200);
    expect(views!.every((v) => v.signature_id === null)).toBe(true);
    const { data: issued } = await head.from("audit_log").select("signature_id").eq("entity", "duty_warnings").eq("action", "insert").order("id", { ascending: false }).limit(3);
    expect(issued!.length).toBeGreaterThan(0);
    expect(issued!.every((v) => v.signature_id === null)).toBe(true);
  });

  it("a later change to a sealed entry is refused, and shows if it is forced", async () => {
    const { data, error } = await dev("dev_tamper_test");
    expect(error).toBeNull();
    expect(data).toEqual({ before: true, blocked: true, after: false });
  });

  it("only the person an escalation is about confirms its receipt, once", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
    const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
    await dev("dev_clear_follow_up");
    expect((await dev("dev_missed_week", { p_teacher: TEACHER, p_week: shiftWeek(weekStart(today, setup!.year.weekendDays), -2), p_lessons: 3, p_class: "1A", p_subject: "MATH" })).error).toBeNull();
    const teacher = await as(TEACHER);
    const id = (await teacher.rpc("warning_list", {})).data![0].id;
    const confirm = async (c: Client) => (await c.rpc("acknowledge_warning", { p_id: id, p_language: "en" })).error?.message;
    expect(await confirm(head)).toBe("not_authorised");
    expect(await confirm(teacher)).toBeUndefined();
    expect(await confirm(teacher)).toBeUndefined();
    const mine = (await teacher.from("acknowledgements").select("id").eq("ref_id", id)).data!;
    expect(mine).toHaveLength(1);
    expect((await (await as("hod.math@nvs-dev.test")).from("acknowledgements").select("id").eq("ref_id", id)).data).toHaveLength(1);
    expect((await (await as("teacher.two@nvs-dev.test")).from("acknowledgements").select("id").eq("ref_id", id)).data).toEqual([]);
    expect((await teacher.rpc("record_signatures", { p_entity: "acknowledgements", p_ids: [mine[0].id] })).data).toHaveLength(1);
    expect((await teacher.from("staff_notices").select("acknowledged_at").eq("ref", id).eq("kind", "warning").single()).data!.acknowledged_at).not.toBeNull();
    await dev("dev_clear_follow_up");
  });
});

describe("meetings and calendars (step 8D)", () => {
  const TEACHER = "teacher@nvs-dev.test";
  const TWO = "teacher.two@nvs-dev.test";
  const NURSE = "nurse@nvs-dev.test";
  const PRINCIPAL = "principal@nvs-dev.test";
  const HR = "hr.head@nvs-dev.test";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
  const day = nextDate(today, 8);
  const ids = new Map<string, string>();
  const dev = (fn: string, args: object = {}) => head.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>;
  const id = (email: string) => ids.get(email)!;
  const propose = async (email: string, time: string, required: string[], optional: string[] = [], warning?: string) =>
    (await as(email)).rpc("propose_meeting", {
      p_subject: "Invented subject", p_notes: "Invented note", p_place: "Room 1", p_date: day, p_start: time, p_minutes: 30,
      p_required: required.map(id), p_optional: optional.map(id), ...(warning ? { p_warning: warning } : {}),
    });
  const answer = async (email: string, meeting: string, a: string, reason = "", times: string[] = []) =>
    (await (await as(email)).rpc("answer_meeting", { p_id: meeting, p_answer: a, p_reason: reason, p_times: times })).error?.message;
  const read = async (email: string, meeting: string) => (await (await as(email)).rpc("meeting_list", { p_id: meeting })).data?.[0];
  const notices = async (email: string) =>
    ((await (await as(email)).from("staff_notices").select("kind, acknowledged_at").like("kind", "meeting%")).data ?? []).filter((n) => !n.acknowledged_at).map((n) => n.kind).sort();
  const level3 = async () => {
    for (const n of [4, 3, 2])
      expect((await dev("dev_missed_week", { p_teacher: TEACHER, p_week: shiftWeek(weekStart(today, setup!.year.weekendDays), -n), p_lessons: 3, p_class: "1A", p_subject: "MATH" })).error).toBeNull();
    return ((await (await as(PRINCIPAL)).rpc("warning_list", {})).data ?? []).find((w) => w.level === 3)!.id;
  };

  beforeAll(async () => {
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-meetings.xlsx", file_sha256: "1".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    for (const s of (await head.from("staff").select("id, email")).data!) ids.set(s.email, s.id);
    await dev("dev_clear_follow_up");
    expect((await dev("dev_clear_meetings")).error).toBeNull();
  }, 60_000);
  afterAll(async () => {
    await dev("dev_clear_meetings");
    await dev("dev_clear_follow_up");
  });

  it("signed-out visitors read nothing; nobody writes a table or runs the job directly", async () => {
    for (const table of ["meetings", "meeting_people", "meeting_suggestions", "meeting_earlier_answers", "busy_times"] as const) {
      const { data, error } = await anon().from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
      expect((await head.from(table).insert({} as never)).error?.code, table).toBe("42501");
    }
    for (const fn of ["staff_directory", "meeting_list"] as const) expect((await anon().rpc(fn, {} as never)).error, fn).not.toBeNull();
    expect((await dev("run_meetings")).error).not.toBeNull();
  });

  it("works out the same answer deadline as the app", async () => {
    const limit = { days: 1, minutes: 120 };
    const cases: [string, string][] = [[`${today}T09:30`, `${nextDate(today, 6)}T10:00`], [`${today}T09:30`, `${nextDate(today)}T10:00`], [`${today}T09:30`, `${today}T11:30`],
      [`${nextDate(today)}T13:00`, `${nextDate(today, 9)}T10:00`], [`${nextDate(today, 2)}T21:00`, `${nextDate(today, 30)}T10:00`], ["2027-06-15T10:00", "2027-07-20T10:00"]];
    for (const [sent, start] of cases) {
      const [a, b] = [Date.parse(`${sent}:00+03:00`), Date.parse(`${start}:00+03:00`)];
      const { data } = await dev("dev_reply_due", { p_sent: new Date(a).toISOString(), p_start: new Date(b).toISOString() });
      expect(Date.parse(data as string), `${sent} ${start}`).toBe(replyDue(a, b, setup!, limit));
    }
  });

  it("is confirmed when every required person has approved, and only the people of a meeting see it", async () => {
    const { data: meeting, error } = await propose(NURSE, "10:00", [TEACHER, TWO], [SUPERVISOR]);
    expect(error).toBeNull();
    expect(await notices(TEACHER)).toEqual(["meeting_request"]);
    expect(await notices(NURSE)).toEqual([]);
    expect(await read(TEACHER, meeting!)).toMatchObject({ status: "proposed", my_answer: "waiting", runs: false, waiting: 2, may_final: false });
    expect((await read(NURSE, meeting!))?.reply_due_at).not.toBeNull();
    for (const email of [HEAD, HR, PRINCIPAL]) {
      expect(await read(email, meeting!)).toBeUndefined();
      expect((await (await as(email)).from("meetings").select("id").eq("id", meeting!)).data).toEqual([]);
      expect((await (await as(email)).rpc("meeting_people_list", { p_id: meeting! })).error).not.toBeNull();
      expect(await answer(email, meeting!, "approved")).toBe("not_authorised");
    }
    expect(await answer(NURSE, meeting!, "approved")).toBe("not_authorised");
    expect(await answer(SUPERVISOR, meeting!, "declined")).toBe("reason_required");
    expect(await answer(SUPERVISOR, meeting!, "declined", "Invented private reason")).toBeUndefined();
    expect(await notices(NURSE)).toEqual(["meeting_answer"]);
    // The reason is for the organiser and the person only.
    const reasonFor = async (email: string) => (await (await as(email)).rpc("meeting_people_list", { p_id: meeting! })).data!.find((p) => p.staff_id === id(SUPERVISOR))!.reason;
    expect([await reasonFor(NURSE), await reasonFor(SUPERVISOR), await reasonFor(TEACHER)]).toEqual(["Invented private reason", "Invented private reason", null]);
    expect((await (await as(TEACHER)).from("meeting_people").select("staff_id").eq("meeting_id", meeting!)).data).toEqual([{ staff_id: id(TEACHER) }]);
    expect(await answer(TEACHER, meeting!, "approved")).toBeUndefined();
    expect((await read(NURSE, meeting!))?.status).toBe("proposed");
    expect(await answer(TWO, meeting!, "approved")).toBeUndefined();
    expect((await read(NURSE, meeting!))?.status).toBe("confirmed");
    expect(await notices(TEACHER)).toEqual(["meeting_confirmed"]);
    expect(await notices(NURSE)).toEqual(["meeting_confirmed"]);
    expect(await notices(SUPERVISOR)).toEqual([]);
    for (const email of [TEACHER, NURSE])
      expect((await (await as(email)).rpc("my_calendar", { p_from: day, p_to: day })).data).toContainEqual(expect.objectContaining({ ref: meeting, state: "confirmed" }));
    // The answer is signed by the person who gave it, also the one that confirmed the meeting.
    const row = (await (await as(TWO)).from("meeting_people").select("id").eq("meeting_id", meeting!).single()).data!.id;
    const signed = (await (await as(NURSE)).rpc("record_signatures", { p_entity: "meeting_people", p_ids: [row] })).data!;
    expect(signed.filter((s) => s.fields.includes("answered_at")).map((s) => s.staff_id)).toEqual([id(TWO)]);
    expect((await (await as(HR)).rpc("record_signatures", { p_entity: "meeting_people", p_ids: [row] })).data).toEqual([]);
  });

  it("shows others only when a person is busy, and keeps own notes private", async () => {
    const teacher = await as(TEACHER);
    expect((await teacher.rpc("save_busy_time", { p_date: day, p_start: "12:00", p_end: "12:45", p_note: "Invented private note" })).error).toBeNull();
    expect((await teacher.rpc("save_busy_time", { p_date: day, p_start: "13:00", p_end: "12:45" })).error?.message).toBe("time_invalid");
    const nurse = await as(NURSE);
    const { data } = await nurse.rpc("busy_times_of", { p_staff: [id(TEACHER)], p_from: day, p_to: day });
    expect(Object.keys(data![0]).sort()).toEqual(["ends_at", "soft", "staff_id", "starts_at"]);
    const start = (t: string) => new Date(`${day}T${t}:00+03:00`).getTime();
    expect(data!.map((b) => Date.parse(b.starts_at))).toEqual(expect.arrayContaining([start("10:00"), start("12:00")]));
    for (const email of [NURSE, HEAD, HR]) expect((await (await as(email)).from("busy_times").select("id")).data).toEqual([]);
    const own = (await teacher.from("busy_times").select("id, note")).data!;
    expect(own.map((o) => o.note)).toEqual(["Invented private note"]);
    expect((await head.from("audit_log").select("id").eq("entity_id", own[0].id)).data).toEqual([]);
    expect((await nurse.rpc("remove_busy_time", { p_id: own[0].id })).error?.message).toBe("not_found");
    expect((await teacher.rpc("remove_busy_time", { p_id: own[0].id })).error).toBeNull();
    const { data: people } = await nurse.rpc("staff_directory");
    expect(people!.length).toBeGreaterThan(5);
    expect(JSON.stringify(people)).not.toContain("@");
  });

  it("refuses two confirmed meetings at the same time, and lets one start when another ends", async () => {
    const { data: second } = await propose(HEAD, "10:15", [TEACHER]);
    expect(await answer(TEACHER, second!, "approved")).toBe("meeting_clash");
    expect((await propose(TEACHER, "10:29", [HEAD])).error?.message).toBe("meeting_clash");
    const { data: after } = await propose(HEAD, "10:30", [TEACHER]);
    expect(await answer(TEACHER, after!, "approved")).toBeUndefined();
    expect((await read(HEAD, after!))?.status).toBe("confirmed");
    // Somebody who approved first and was then taken by another meeting holds the first one back.
    const { data: a } = await propose(HEAD, "11:30", [TEACHER, TWO]);
    expect(await answer(TEACHER, a!, "approved")).toBeUndefined();
    const { data: b } = await propose(NURSE, "11:30", [TEACHER]);
    expect(await answer(TEACHER, b!, "approved")).toBeUndefined();
    expect(await answer(TWO, a!, "approved")).toBeUndefined();
    expect((await read(HEAD, a!))?.status).toBe("proposed");
    expect(await notices(HEAD)).toContain("meeting_clash");
  });

  it("a new time asks everyone again and keeps the earlier answers; only the organiser changes or cancels", async () => {
    const { data: meeting } = await propose(NURSE, "07:00", [TEACHER], [TWO]);
    expect(await answer(TEACHER, meeting!, "other_time", "", [])).toBe("time_or_reason");
    expect(await answer(TEACHER, meeting!, "other_time", "", ["x"])).toBe("time_invalid");
    expect(await answer(TEACHER, meeting!, "other_time", "", ["08:00", "08:30", "09:00", "09:30"].map((t) => `${day} ${t}`))).toBe("time_invalid");
    expect(await answer(TEACHER, meeting!, "other_time", "", [`${day} 08:00`])).toBeUndefined();
    const nurse = await as(NURSE);
    expect((await nurse.from("meeting_suggestions").select("starts_at").eq("meeting_id", meeting!)).data).toHaveLength(1);
    expect((await (await as(TWO)).from("meeting_suggestions").select("starts_at").eq("meeting_id", meeting!)).data).toEqual([]);
    const change = async (c: Client, time: string, place = "Room 2") =>
      (await c.rpc("change_meeting", { p_id: meeting!, p_subject: "Invented subject", p_notes: "", p_place: place, p_date: day, p_start: time, p_minutes: 30 })).error?.message;
    expect(await change(await as(TEACHER), "08:00")).toBe("not_authorised");
    expect(await change(nurse, "08:00")).toBeUndefined();
    expect(await read(TEACHER, meeting!)).toMatchObject({ round: 2, my_answer: "waiting", status: "proposed", place: "Room 2" });
    expect((await (await as(TEACHER)).from("meeting_earlier_answers").select("round, answer").eq("meeting_id", meeting!)).data).toEqual([{ round: 1, answer: "other_time" }]);
    expect(await notices(TWO)).toContain("meeting_moved");
    expect(await answer(TEACHER, meeting!, "approved")).toBeUndefined();
    expect(await change(nurse, "08:00", "Room 3")).toBeUndefined();
    expect(await read(NURSE, meeting!)).toMatchObject({ status: "confirmed", place: "Room 3" });
    expect((await nurse.rpc("set_final_time", { p_id: meeting!, p_place: "Room 3", p_date: day, p_start: "09:00", p_minutes: 30 })).error?.message).toBe("final_too_early");
    expect((await nurse.rpc("set_meeting_required", { p_id: meeting!, p_staff: id(TEACHER), p_required: false })).error?.message).toBe("person_required");
    expect((await nurse.rpc("add_to_meeting", { p_id: meeting!, p_staff: id(SUPERVISOR), p_required: false })).error).toBeNull();
    expect((await nurse.rpc("add_to_meeting", { p_id: meeting!, p_staff: id(SUPERVISOR), p_required: false })).error?.message).toBe("already_invited");
    expect((await (await as(TEACHER)).rpc("cancel_meeting", { p_id: meeting!, p_reason: "x" })).error?.message).toBe("not_authorised");
    expect((await nurse.rpc("cancel_meeting", { p_id: meeting!, p_reason: " " })).error?.message).toBe("reason_required");
    expect((await nurse.rpc("cancel_meeting", { p_id: meeting!, p_reason: "Invented" })).error).toBeNull();
    expect(await answer(TEACHER, meeting!, "approved")).toBe("meeting_closed");
  });

  it("making somebody optional can confirm a meeting", async () => {
    const { data: meeting } = await propose(NURSE, "06:00", [TEACHER, TWO]);
    await answer(TEACHER, meeting!, "approved");
    await answer(TWO, meeting!, "declined", "Invented");
    expect((await (await as(NURSE)).rpc("set_meeting_required", { p_id: meeting!, p_staff: id(TWO), p_required: false })).error).toBeNull();
    expect((await read(NURSE, meeting!))?.status).toBe("confirmed");
  });

  it("the meeting about an escalation: Principal or HR only, no declining, a final time only when no time was agreed", async () => {
    const warning = await level3();
    for (const email of [HEAD, HR, TEACHER, "vice.principal@nvs-dev.test"]) expect((await propose(email, "09:00", [], [], warning)).error?.message, email).toBe("not_authorised");
    const { data: meeting, error } = await propose(PRINCIPAL, "09:00", [], [], warning);
    expect(error).toBeNull();
    expect((await propose(PRINCIPAL, "09:30", [], [], warning)).error?.message).toBe("meeting_exists");
    expect(await read(TEACHER, meeting!)).toMatchObject({ kind: "escalation", subject: "", about_me: true, my_required: true });
    expect(await read(HR, meeting!)).toMatchObject({ status: "proposed", runs: false, my_answer: null });
    expect(await read(HEAD, meeting!)).toBeUndefined();
    expect(await answer(TEACHER, meeting!, "declined", "Invented")).toBe("cannot_decline");
    const principal = await as(PRINCIPAL);
    const final = async (c: Client, time = "09:15") => (await c.rpc("set_final_time", { p_id: meeting!, p_place: "Office", p_date: day, p_start: time, p_minutes: 30 })).error?.message;
    expect(await final(principal)).toBe("final_too_early");
    expect((await principal.rpc("set_meeting_required", { p_id: meeting!, p_staff: id(TEACHER), p_required: false })).error?.message).toBe("person_required");
    expect(await answer(TEACHER, meeting!, "other_time", "", [`${day} 13:00`])).toBe("reason_required");
    expect(await answer(TEACHER, meeting!, "other_time", "Invented reason", [`${day} 13:00`])).toBeUndefined();
    expect((await read(PRINCIPAL, meeting!))?.may_final).toBe(true);
    expect(await final(await as(HR))).toBe("not_authorised");
    expect(await final(principal, "10:00")).toBe("meeting_clash"); // the teacher has a confirmed meeting then
    expect(await final(principal)).toBeUndefined();
    expect(await read(TEACHER, meeting!)).toMatchObject({ status: "confirmed", my_answer: "waiting" });
    expect((await read(TEACHER, meeting!))?.final_at).not.toBeNull();
    expect((await (await as(TEACHER)).rpc("my_calendar", { p_from: day, p_to: day })).data).toContainEqual(expect.objectContaining({ ref: meeting, state: "confirmed" }));
    expect(await final(principal)).toBe("final_too_early");
    expect((await (await as(HR)).from("meeting_earlier_answers").select("reason").eq("meeting_id", meeting!)).data).toEqual([{ reason: "Invented reason" }]);
    // Cancelling the escalation cancels its meeting.
    expect((await principal.rpc("cancel_warning", { p_id: warning, p_reason: "Invented" })).error).toBeNull();
    expect((await read(TEACHER, meeting!))?.status).toBe("cancelled");
  });

  it("the job reminds, lapses and tells of absences, once each", async () => {
    await dev("dev_clear_meetings");
    const { data: waiting } = await propose(NURSE, "10:00", [TEACHER, TWO], [SUPERVISOR]);
    await answer(TWO, waiting!, "approved");
    expect((await dev("dev_age_meeting", { p_id: waiting, p_what: "due" })).error).toBeNull();
    const { data: over } = await propose(NURSE, "12:00", [TWO]);
    expect((await dev("dev_age_meeting", { p_id: over, p_what: "over" })).error).toBeNull();
    const officer = await as("substitutions@nvs-dev.test");
    // The absence day must be a school day; otherwise there is nothing to record.
    const absent = schoolDay(day, setup!);
    if (absent) expect((await officer.rpc("record_teacher_absence", { p_staff: id(TWO), p_from: day, p_to: day, p_reason: "Invented" })).error).toBeNull();
    for (let i = 0; i < 2; i++) expect((await dev("dev_run_meetings")).error).toBeNull();
    expect(await notices(TEACHER)).toEqual(["meeting_reminder", "meeting_request"]);
    expect(await notices(SUPERVISOR)).toEqual(["meeting_request"]);
    expect(await notices(NURSE)).toEqual([...(absent ? ["meeting_absent"] : []), "meeting_lapsed", "meeting_unanswered"]);
    expect(await notices(TWO)).toEqual(["meeting_lapsed"]);
    expect((await read(NURSE, over!))?.status).toBe("lapsed");
    if (absent) {
      const row = (await officer.from("teacher_absences").select("id").eq("staff_id", id(TWO)).eq("on_date", day).single()).data!;
      await officer.rpc("remove_teacher_absence", { p_id: row.id });
    }
  });
});

describe("the HR record (step 8C-2)", () => {
  const TEACHER = "teacher@nvs-dev.test";
  const TWO = "teacher.two@nvs-dev.test";
  const HOD = "hod.math@nvs-dev.test";
  const PRINCIPAL = "principal@nvs-dev.test";
  const HR = "hr.head@nvs-dev.test";
  const TABLES = ["hr_cases", "hr_case_steps", "late_duties", "duty_rules", "duty_rule_steps", "duty_days_closed"] as const;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
  const week = (n: number) => shiftWeek(weekStart(today, setup!.year.weekendDays), -n);
  const dev = (fn: string, args: object = {}) => head.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>;
  // Each teacher with a class of their own, so their lessons never meet.
  const missed = async (teacher: string, weeksAgo: number) =>
    expect((await dev("dev_missed_week", { p_teacher: teacher, p_week: week(weeksAgo), p_lessons: 3, p_class: teacher === TWO ? "5A" : "1A", p_subject: "MATH" })).error).toBeNull();
  const warnings = async (email: string, filter: { p_staff?: string; p_archive?: boolean } = {}) => (await (await as(email)).rpc("warning_list", filter)).data ?? [];
  const cases = async (email: string, archive = false) => (await (await as(email)).rpc("hr_case_list", { p_archive: archive })).data ?? [];
  const step = async (email: string, id: string, s: string, body = "Invented", detail: Json = {}) =>
    (await (await as(email)).rpc("hr_step", { p_case: id, p_step: s, p_body: body, p_detail: detail })).error?.message;
  const receipt = async (email: string, id: string) => (await (await as(email)).rpc("acknowledge_hr_case", { p_case: id, p_language: "en" })).error?.message;
  const outcome = async (email: string, id: string, o: string) =>
    (await (await as(email)).rpc("record_warning_outcome", { p_id: id, p_outcome: o, p_text: "Invented minutes" })).error?.message;
  const working = (d: string) => isSchoolDay(d, setup!.year.weekendDays, setup!.calendar);
  const months = (from: string, n: number) => addMonths(from, n);
  const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
  /** Level 3 of a teacher, from three weeks in a row. */
  const level3 = async (teacher: string) => {
    for (const n of [4, 3, 2]) await missed(teacher, n);
    return (await warnings(PRINCIPAL)).find((w) => w.level === 3 && w.staff_en === (teacher === TEACHER ? "Test Teacher" : "Test Teacher Two"))!;
  };

  beforeAll(async () => {
    const { data: batch } = await head
      .from("import_batches")
      .insert({ file_name: "rls-hr.xlsx", file_sha256: "2".repeat(64), year_name: setup!.year.name, has_errors: false, issues: [], setup: JSON.parse(JSON.stringify(setup)) })
      .select("id")
      .single();
    expect((await head.rpc("apply_year_import", { p_batch: batch!.id })).error).toBeNull();
    expect((await dev("dev_clear_follow_up")).error).toBeNull();
  }, 60_000);
  afterAll(async () => {
    await dev("dev_clear_follow_up");
  });

  it("signed-out visitors read nothing; nobody writes the tables or runs the job directly", async () => {
    // duty_rules and its companions are not in the app's types: nothing in the app reads them.
    const from = (c: Client, t: string) => c.from(t as "hr_cases");
    for (const table of TABLES) {
      const { data, error } = await from(anon(), table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
      expect((await from(head, table).insert({} as never)).error?.code, table).toBe("42501");
    }
    expect((await anon().rpc("hr_case_list", {})).error).not.toBeNull();
    expect((await head.rpc("hr_staff", {})).error?.message).toBe("not_authorised");
    expect((await dev("close_duties")).error).not.toBeNull();
  });

  it("a referral opens a case; the steps go in order, each by the right person; a decided case cannot be cancelled", async () => {
    const three = await level3(TEACHER);
    expect(await outcome(PRINCIPAL, three.id, "hr_referral")).toBeUndefined();
    const c = (await cases(HR)).find((x) => x.warning_id === three.id)!;
    expect(c).toMatchObject({ kind: "hr", next: ["fault"], known_on: today, start_by: addDays(today, 7), decide_by: addDays(today, 30), acts: true });
    expect((await cases(TEACHER)).map((x) => [x.id, x.mine, x.acts])).toEqual([[c.id, true, false]]);
    for (const email of [HOD, PRINCIPAL, HEAD, TWO, SUPERVISOR]) expect(await cases(email), email).toEqual([]);

    expect(await step(TEACHER, c.id, "fault")).toBe("not_authorised");
    expect(await step(PRINCIPAL, c.id, "fault")).toBe("not_authorised");
    expect(await step(HR, c.id, "decision", "Invented", { decision: "written_notice" })).toBe("step_not_now");
    expect(await step(HR, c.id, "fault", " ")).toBe("text_required");
    expect(await step(HR, c.id, "fault")).toBeUndefined();
    expect((await (await as(TEACHER)).from("staff_notices").select("kind").eq("ref", c.id)).data?.map((n) => n.kind)).toEqual(["hr_fault"]);
    expect(await step(HOD, c.id, "answer")).toBe("not_authorised");
    expect(await step(TEACHER, c.id, "answer")).toBeUndefined();
    expect(await step(HR, c.id, "decision", "Invented", { decision: "written_notice" })).toBe("step_not_now"); // no hearing yet
    expect(await step(HR, c.id, "hearing")).toBeUndefined();
    expect(await step(HR, c.id, "decision", "Invented", { decision: "pay_cut" })).toBe("decision_invalid");
    expect(await step(HR, c.id, "decision", "Invented reasons", { decision: "written_notice" })).toBeUndefined();
    expect((await warnings(TEACHER)).find((w) => w.id === three.id)?.hr_text).toBe("Invented reasons");
    expect((await (await as(HEAD)).rpc("cancel_warning", { p_id: three.id, p_reason: "Invented" })).error?.message).toBe("hr_decided");

    // Told: by the person's receipt (or a registered letter recorded by HR), once.
    expect(await step(TEACHER, c.id, "told", "", { letter: "R1" })).toBe("not_authorised");
    expect(await receipt(HOD, c.id)).toBe("not_authorised");
    expect(await receipt(TEACHER, c.id)).toBeUndefined();
    expect(await receipt(TEACHER, c.id)).toBe("step_not_now");
    const told = (await cases(TEACHER))[0];
    expect(told.complaint_by).toBe(complaintDue(today, 7, working));
    expect((await (await as(TEACHER)).rpc("hr_complaint_due", { p_told: today })).data).toBe(told.complaint_by);
    expect(await step(TEACHER, c.id, "complaint")).toBeUndefined();
    expect(await step(TEACHER, c.id, "complaint_answer")).toBe("not_authorised");
    expect(await step(HR, c.id, "complaint_answer")).toBeUndefined();
    expect(await step(HR, c.id, "lifted", "")).toBe("step_not_now");

    // Six months after the decision a written notice can be lifted; the case moves to the archive, for HR only.
    expect((await dev("dev_age_case", { p_id: c.id, p_days: daysBetween(months(today, -6), today) })).error).toBeNull();
    expect((await cases(HR)).find((x) => x.id === c.id)?.next).toEqual(["lifted"]);
    expect(await step(TEACHER, c.id, "lifted", "")).toBe("not_authorised");
    expect(await step(HR, c.id, "lifted", "")).toBeUndefined();
    expect(await cases(TEACHER)).toEqual([]);
    expect(await cases(TEACHER, true)).toEqual([]);
    expect((await cases(HR, true)).map((x) => x.id)).toContain(c.id);
    expect((await (await as(TEACHER)).from("hr_case_steps").select("id").eq("case_id", c.id)).data).toEqual([]);
    expect((await (await as(HR)).rpc("record_signatures", { p_entity: "hr_case_steps", p_ids: ((await (await as(HR)).from("hr_case_steps").select("id").eq("case_id", c.id)).data ?? []).map((x) => x.id) })).data?.length).toBeGreaterThanOrEqual(6);
  });

  it("the Principal's written warning follows the same steps: receipt, complaint and lifting", async () => {
    const three = await level3(TWO);
    expect(await outcome(PRINCIPAL, three.id, "written_warning")).toBeUndefined();
    const c = (await cases(TWO))[0];
    expect(c).toMatchObject({ kind: "principal", decision: "written_warning", next: ["told"], lift_from: months(today, 6) });
    expect((await cases(HEAD)).map((x) => x.id)).toContain(c.id); // the Principal and the Head of Office follow it
    expect(await step(HR, c.id, "fault")).toBe("step_not_now");
    expect(await receipt(TWO, c.id)).toBeUndefined();
    expect((await cases(TWO))[0].next).toEqual(["complaint"]);
  });

  it("escalations count for six months: older ones leave the person's view and stay with HR", async () => {
    await dev("dev_clear_follow_up");
    await missed(TEACHER, 9);
    const [first] = await warnings(TEACHER);
    // One day short of six months: it still counts.
    expect((await dev("dev_age_warning", { p_id: first.id, p_days: daysBetween(months(today, -6), today) - 1 })).error).toBeNull();
    await missed(TEACHER, 8);
    expect((await warnings(TEACHER))[0]).toMatchObject({ level: 2, earlier: 1 });
    // Exactly six months: it no longer counts.
    expect((await dev("dev_age_warning", { p_id: first.id, p_days: 1 })).error).toBeNull();
    await missed(TEACHER, 7);
    expect((await warnings(TEACHER)).map((w) => w.level)).toEqual([2, 2]);
    expect((await warnings(HR, { p_archive: true })).map((w) => w.id)).toContain(first.id);
    expect(await warnings(TEACHER, { p_archive: true })).toEqual([]);
    const staffId = (await warnings(HR)).find((w) => w.mine === false && w.staff_en === "Test Teacher")!.staff_id;
    const row = ((await (await as(HR)).rpc("hr_staff", {})).data ?? []).find((r) => r.staff_id === staffId)!;
    expect(row).toMatchObject({ escalations: 2, top_level: 2, archived: 1 });
    // Opening a record is logged; the archive is HR's only.
    expect((await (await as(TEACHER)).rpc("open_staff_record", { p_staff: staffId })).error).toBeNull();
    expect((await (await as(TEACHER)).rpc("open_staff_record", { p_staff: staffId, p_archive: true })).error?.message).toBe("not_authorised");
    expect((await (await as(TWO)).rpc("open_staff_record", { p_staff: staffId })).error?.message).toBe("not_authorised");
    expect((await (await as(HR)).rpc("open_staff_record", { p_staff: staffId, p_archive: true })).error).toBeNull();
  });

  it("HR reads no student data", async () => {
    const hr = await as(HR);
    for (const table of ["students", "guardians", "student_guardians", "student_enrolments", "attendance_entries", "late_arrivals", "parent_contacts", "followup_cases"] as const) {
      const { data, error } = await hr.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
  });

  it("the nightly job gives a past day the same duty levels as the control engine", async () => {
    const building = setup!.buildings.find((b) => b.code === "B7")!;
    // The first teaching day of a month before today, so no earlier late arrival of the month counts on either side.
    const days = datesBetween(setup!.year.firstDay, addDays(today, -1)).filter((d) => isTeachingDay(d, setup!));
    const day = [...days].reverse().find((d) => days.indexOf(d) === 0 || days[days.indexOf(d) - 1].slice(0, 7) !== d.slice(0, 7));
    expect(day).toBeDefined();
    const input = { date: day!, setup: setup!, building, absence: null, earlierLateArrivals: 0 };
    const items = dutyLevels({ ...input, confirmations: [] });
    expect(items.length).toBeGreaterThan(5);
    // On time, a few minutes late, exactly at a level's time, just after it, or not at all.
    const offsets = [-10, 3, 5, 6, null];
    const confirmations = items.flatMap((i, n) => (offsets[n % 5] === null ? [] : [{ taskNo: i.taskNo, slot: i.slot, atMinutes: i.dueMinutes + offsets[n % 5]! }]));
    const app = dutyLevels({ ...input, confirmations });
    const { data, error } = await dev("dev_duty_day", { p_date: day, p_building: building.code, p_conf: confirmations.map((c) => ({ task: c.taskNo, slot: c.slot, at: c.atMinutes })) });
    expect(error).toBeNull();
    const sort = <T extends { taskNo: number; slot: string }>(rows: T[]) => [...rows].sort((a, b) => a.taskNo - b.taskNo || a.slot.localeCompare(b.slot));
    expect(sort(data as typeof app)).toEqual(sort(app));
    expect(app.some((d) => d.level >= 2)).toBe(true);
  });
});
