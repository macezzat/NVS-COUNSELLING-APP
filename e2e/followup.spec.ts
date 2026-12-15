import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import { isTeachingDay } from "../src/lib/control/engine";
import { readYearSetup } from "../src/lib/setup/parse-workbook";
import { datesBetween } from "../src/lib/setup/school-days";
import { buildXlsx, controlTestSheets } from "../src/lib/setup/test-workbook";
import type { Database } from "../src/lib/supabase/types";
import { byTestId, importTodaySetup, openMenu, signIn, today, USERS, visible } from "./helpers";

// Invented pupils, development project only. The pupils and their earlier absences are prepared
// through the app's own database functions; calls, cases and printouts go through the screens.
config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (url.includes("tudrgzthchkaeekevvbu")) throw new Error("These tests need the development project.");
const clock = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", timeStyle: "short" }).format(new Date());

test.describe.configure({ mode: "serial" });
let RUN = "";
let head: SupabaseClient<Database>;
const pupil: Record<string, { no: string; id: string }> = {};

async function api(email: string) {
  const c = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: process.env.DEV_LOGIN_PASSWORD! });
  if (error) throw new Error(error.message);
  return c;
}

const card = (page: Page, name: string) => byTestId(page, `call-${pupil[name].no}`);
async function logCall(page: Page, name: string, guardian: string, outcome: string, reason = "") {
  const c = card(page, name);
  await c.locator("select[name=guardian]").selectOption({ label: guardian });
  await c.locator("select[name=outcome]").selectOption(outcome);
  await c.getByLabel("Reason given by the parent").fill(reason);
  await c.getByRole("button", { name: "Save" }).click();
}

test.beforeAll(({}, info) => {
  test.skip(clock() < "07:31", "The register opens at 7:30 Bahrain time.");
  RUN = `${Date.now().toString(36)}${info.project.name[0]}`;
});

test("this run's pupils: one absent for the third day, one for the seventh", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, USERS.head);
  await importTodaySetup(page);
  head = await api("head.office@nvs-dev.test");
  const registration = await api("registration@nvs-dev.test");
  for (const name of ["Third", "Seventh"]) {
    const guardian = (n: string, relation: string, phone: string) => ({ name: `Test ${n} ${name}`, relation, phone, mayCollect: true });
    const { data, error } = await registration.rpc("save_student", {
      p_student_no: null,
      p_data: {
        nameEn: `Call ${name} ${RUN}`, nameAr: "طالب تجريبي للمتابعة", classCode: "1A", bus: false, status: "enrolled",
        guardians: [guardian("Father", "Father", "+97330000071"), guardian("Mother", "Mother", "+97330000072")],
      },
    });
    expect(error).toBeNull();
    const { data: row } = await head.from("students").select("id").eq("student_no", data as string).single();
    pupil[name] = { no: data as string, id: row!.id };
  }
  const { setup } = readYearSetup(buildXlsx(controlTestSheets(today)));
  const days = datesBetween(setup!.year.firstDay, today).filter((d) => d <= today && isTeachingDay(d, setup!)).slice(-7);
  for (const [i, day] of days.entries()) {
    const absent = [pupil.Seventh, ...(i >= 4 ? [pupil.Third] : [])].map((p) => ({ student: p.id, status: "absent", reason: "" }));
    const { error } = await head.rpc("save_register", { p_class: "1A", p_date: day, p_entries: absent, p_complete: true, p_change_reason: "End-to-end test" });
    expect(error).toBeNull();
  }
});

test("the supervisor calls every guardian; then the parent answers; task 23 is done", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Parent calls" })).click();
  await expect(card(page, "Third").getByTestId("call-state")).toHaveText("Reason not known");
  await expect(card(page, "Third")).toContainText("Days absent in a row: 3");
  await logCall(page, "Third", "Test Father Third (Father)", "Reached");
  await expect(byTestId(page, "form-error")).toContainText("write the reason given");
  await logCall(page, "Third", "Test Father Third (Father)", "No answer");
  await expect(byTestId(page, "flash")).toHaveText("Saved.");
  await expect(card(page, "Third").getByTestId("call-state")).toHaveText("Reason not known");
  await logCall(page, "Third", "Test Mother Third (Mother)", "Number not working");
  await expect(card(page, "Third").getByTestId("call-state")).toHaveText("Every guardian tried: reason not known");
  await card(page, "Third").getByText("Record the call").click();
  await logCall(page, "Third", "Test Mother Third (Mother)", "Reached", "Invented fever");
  await expect(card(page, "Third").getByTestId("call-state")).toHaveText("Called");
  await expect(card(page, "Third").getByTestId("given-reason")).toContainText("Invented fever");

  // The other absent pupils of the day (this and earlier test runs) are called too.
  const { data: absent } = await head
    .from("attendance_entries")
    .select("student_id, attendance_registers!inner(on_date, class_code)")
    .eq("attendance_registers.on_date", today)
    .eq("attendance_registers.class_code", "1A")
    .eq("status", "absent");
  const { data: called } = await head.from("parent_contacts").select("student_id").eq("on_date", today).eq("reason", "absence").eq("outcome", "reached").is("cancelled_at", null);
  for (const a of (absent ?? []).filter((x) => !called!.some((c) => c.student_id === x.student_id))) {
    const { error } = await head.rpc("log_contact", { p_student: a.student_id, p_data: { direction: "outgoing", person: "Test Parent", channel: "phone", reason: "absence", outcome: "reached", given_reason: "Invented reason" } });
    expect(error).toBeNull();
  }
  await page.goto("/en/today?building=B7");
  // Calls finished after 3:30 pm leave the task missed (rule of 14 Dec 2026).
  await expect(byTestId(page, "task-23").getByTestId("state")).toHaveText(clock() < "15:30" ? /^(Done on time|Done late|Excused)$/ : /^(Done on time|Done late|Excused|Missed)$/);
  await byTestId(page, "task-23").getByRole("link", { name: "Open call list" }).click();
  await expect(byTestId(page, "called")).toHaveText(/^(\d+) of \1 called$/);
});

test("the third absence opened a case; the counsellor contacts the parent and closes it", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Attendance follow-up" })).click();
  const line = byTestId(page, `case-${pupil.Third.no}`);
  await expect(line).toContainText("Absence without excuse: 3 days");
  // The supervisor's call this morning already counts.
  await expect(line.getByTestId("missing")).toHaveText("Counsellor has not contacted the parent");
  await line.getByRole("link", { name: "Show" }).click();
  await expect(byTestId(page, "counted-days").getByRole("listitem")).toHaveCount(3);
  await expect(byTestId(page, "close-needs")).toBeVisible();
  const address = page.url();

  await page.context().clearCookies();
  await signIn(page, USERS.counsellor);
  if (clock() < "15:30") {
    await page.goto("/en/alerts");
    await expect(byTestId(page, "alerts")).toContainText(`Call Third ${RUN}: Absence without excuse: 3 days`);
  }
  await page.goto(address);
  await visible(page.getByRole("link", { name: "Record a parent contact" })).click();
  await visible(page.locator("select[name=guardian]")).selectOption({ label: "Test Father Third (Father)" });
  await visible(page.getByLabel("Summary")).fill("Parent will bring a medical note");
  await visible(page.getByRole("button", { name: "Save", exact: true })).click();
  await expect(byTestId(page, "contacts-done")).toBeVisible();
  await visible(page.locator("select[name=kind]")).selectOption("Verbal warning");
  await visible(page.getByRole("button", { name: "Add", exact: true })).click();
  await expect(byTestId(page, "actions")).toContainText("Verbal warning");
  await visible(page.getByLabel("Outcome")).fill("Medical note promised");
  await visible(page.getByRole("button", { name: "Close the case" })).click();
  await expect(byTestId(page, "flash")).toHaveText("The case has been closed.");
  await expect(byTestId(page, "case-state")).toHaveText("Closed");
  await page.goto(`${address.split("?")[0]}/print`);
  await expect(byTestId(page, "print-case")).toContainText("Medical note promised");
  await expect(byTestId(page, "print-case")).toContainText("حالة متابعة الغياب والتأخر");
});

test("the seventh absence reaches the Principal, who reads but does not write", async ({ page }) => {
  await signIn(page, USERS.principal);
  await page.goto("/en/alerts");
  const alert = byTestId(page, "alert-24-L3").filter({ hasText: `Call Seventh ${RUN}` });
  // A case that opens after 3:30 pm belongs to the next school day, and so does its alert.
  const sameDay = clock() < "15:30";
  if (sameDay) {
    await expect(alert).toContainText("Absence without excuse: 7 days");
    await alert.getByRole("link", { name: "Open the case" }).click();
    await expect(byTestId(page, "case-title")).toHaveText("Absence without excuse: 7 days");
    await expect(visible(page.getByRole("button", { name: "Add", exact: true }))).toHaveCount(0);
  }
  await page.goto(`/en/students/${pupil.Seventh.no}`);
  await expect(byTestId(page, "count-unexcused")).toContainText("7");
  await expect(byTestId(page, `case-${pupil.Seventh.no}`)).toHaveCount(3); // 3, 5 and 7
  if (!sameDay) return;
  await page.goto("/en/alerts");
  await alert.getByRole("button", { name: "Acknowledge" }).click();
  await expect(alert.getByTestId("acknowledged")).toBeVisible();
});

test("an incoming call is logged, followed up and printed; reception has no access; Arabic pages", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await page.goto("/en/contacts");
  await visible(page.getByRole("link", { name: "New contact" })).click();
  await visible(page.getByRole("searchbox")).fill(pupil.Seventh.no);
  await visible(page.getByRole("button", { name: "Find" })).click();
  await byTestId(page, "results").getByRole("link", { name: "Choose" }).click();
  await visible(page.locator("select[name=direction]")).selectOption("Incoming");
  await visible(page.locator("select[name=guardian]")).selectOption("OTHER");
  await visible(page.getByLabel("Name of the other person")).fill("Test Uncle");
  await visible(page.locator("select[name=reason]")).selectOption("Complaint");
  await visible(page.getByLabel("Summary")).fill(`Invented question ${RUN}`);
  await visible(page.getByLabel("Follow-up date")).fill(today);
  await visible(page.getByRole("button", { name: "Save", exact: true })).click();
  await expect(byTestId(page, "flash")).toHaveText("Saved.");
  const entry = byTestId(page, `contact-${pupil.Seventh.no}`).filter({ hasText: `Invented question ${RUN}` });
  await expect(entry.getByTestId("contact-state")).toHaveText("Open");
  await entry.getByText("Add the follow-up").click();
  await entry.getByLabel("Follow-up result").fill("Answered");
  await entry.getByRole("button", { name: "Close", exact: true }).click();
  await expect(entry.getByTestId("contact-state")).toHaveText("Closed");
  await visible(page.getByRole("link", { name: "Print (A4)" })).click();
  await expect(byTestId(page, "print-contacts")).toContainText(`Invented question ${RUN}`);
  await expect(byTestId(page, "print-contacts")).toContainText("سجل التواصل مع أولياء الأمور");
  for (const [path, heading] of [["calls", "اتصالات أولياء الأمور"], ["contacts", "سجل التواصل مع أولياء الأمور"], ["followup", "متابعة الغياب والتأخر"]]) {
    await page.goto(`/ar/${path}`);
    await expect(visible(page.getByRole("heading", { name: heading, level: 1 }))).toBeVisible();
  }

  await page.context().clearCookies();
  await signIn(page, USERS.reception);
  for (const path of ["calls", "contacts", "contacts/new", "followup"]) {
    await page.goto(`/en/${path}`);
    await expect(byTestId(page, "not-allowed")).toBeVisible();
  }
});
