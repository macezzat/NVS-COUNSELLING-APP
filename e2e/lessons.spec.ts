import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import type { Database } from "../src/lib/supabase/types";
import { buildXlsx } from "../src/lib/setup/test-workbook";
import { byTestId, importTodaySetup, openMenu, signIn, today, USERS, visible } from "./helpers";

// Invented pupils, development project only. Period 8 of the invented year runs during the test.
// Each run has its own lesson groups in class 1A, so earlier runs of the day do not matter.
config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (url.includes("tudrgzthchkaeekevvbu")) throw new Error("These tests need the development project.");
const bahrain = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", timeStyle: "short" }).format(new Date(ms));
const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(`${today}T00:00:00Z`).getUTCDay()];

test.describe.configure({ mode: "serial" });
let RUN = "";
const pupil: Record<string, string> = {};
const group = (n: string) => `${n}${RUN}`;
const card = (page: Page, n: string) => byTestId(page, `lesson-1A-8-${group(n)}`);
const row = (page: Page, name: string) => byTestId(page, `mark-${pupil[name]}`);

async function api(email: string) {
  const c = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: process.env.DEV_LOGIN_PASSWORD! });
  if (error) throw new Error(error.message);
  return c;
}
async function switchTo(page: Page, name: string) {
  await page.context().clearCookies();
  await signIn(page, name);
}

test.beforeAll(({}, info) => {
  test.skip(bahrain(Date.now()) < "07:40" || bahrain(Date.now()) > "23:00", "The register opens at 7:30 Bahrain time, and the test lesson must end before midnight.");
  RUN = `${Date.now().toString(36)}${info.project.name[0]}`.toUpperCase();
});

test("the Head of Office loads the timetable from the Excel form", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, USERS.head);
  // Started 5 minutes ago and has 50 minutes to run.
  await importTodaySetup(page, { start: bahrain(Date.now() - 5 * 60_000), end: bahrain(Date.now() + 50 * 60_000) });
  const registration = await api("registration@nvs-dev.test");
  for (const name of ["Missing", "Late", "Other"]) {
    const { data, error } = await registration.rpc("save_student", {
      p_student_no: null,
      p_data: { nameEn: `Lesson ${name} ${RUN}`, nameAr: "طالب تجريبي للحصص", classCode: "1A", bus: false, status: "enrolled", guardians: [] },
    });
    expect(error).toBeNull();
    pupil[name] = data as string;
  }
  const head = await api("head.office@nvs-dev.test");
  expect((await head.rpc("save_register", { p_class: "1A", p_date: today, p_entries: [], p_complete: true, p_change_reason: "End-to-end test" })).error).toBeNull();

  await openMenu(page);
  await visible(page.getByRole("link", { name: "Class timetable" })).click();
  const download = page.waitForEvent("download");
  await byTestId(page, "download-blank").click();
  expect((await download).suggestedFilename()).toContain("00-FRM-07");

  const head3 = [["Class Timetable"], [], []];
  const columns = ["Class", "Day", "Period", "Subject", "Teacher 1", "Teacher 2", "Room", "Group"];
  const file = (subject: string) => ({
    name: `timetable-${RUN}.xlsx`,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(buildXlsx({ Timetable: [...head3, columns,
      ["1A", day, 8, subject, "Test Teacher", null, null, group("A")],
      ["1A", day, 8, "Chemistry", "Test Teacher Two", null, "Lab", group("B")],
      ["5A", day, 8, "Mathematics", "New Teacher", null, null, null],
    ] })),
  });
  const upload = async (subject: string) => {
    await visible(page.locator("input[type=file]")).setInputFiles(file(subject));
    await visible(page.getByLabel("Starts on")).fill(today);
    await visible(page.getByRole("button", { name: "Check the timetable" })).click();
  };
  await upload("Alchemy");
  await expect(byTestId(page, "has-errors")).toBeVisible();
  await expect(byTestId(page, "issue-error")).toContainText("Alchemy");
  await upload("Biology");
  await expect(byTestId(page, "batch-lessons")).toHaveText("3");
  await expect(byTestId(page, "issues")).toContainText("New Teacher");
  await visible(page.getByRole("button", { name: "Apply this timetable" })).click();
  await expect(byTestId(page, "flash")).toHaveText("The timetable has been applied.");
  await expect(byTestId(page, "batch-status")).toHaveText("Applied");
});

test("a teacher chooses the group, then records one absent and one late", async ({ page }) => {
  await signIn(page, USERS.teacher);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "My lessons" })).click();
  await expect(card(page, "A").getByTestId("lesson-state")).toHaveText(/Record now|Time is up, record now/);
  await card(page, "A").getByRole("link", { name: "Open" }).click();
  await expect(byTestId(page, "group-empty")).toBeVisible();
  await visible(page.getByRole("link", { name: "Change the group" })).click();
  for (const name of ["Missing", "Late", "Other"]) await byTestId(page, `member-${pupil[name]}`).getByRole("checkbox").check();
  await visible(page.getByRole("button", { name: "Save the group" })).click();
  await expect(byTestId(page, "flash")).toHaveText("The group has been saved.");
  await expect(byTestId(page, "lesson-register").getByRole("listitem")).toHaveCount(3);

  await row(page, "Missing").getByText("Absent", { exact: true }).click();
  await row(page, "Late").getByText("Late", { exact: true }).click();
  await row(page, "Late").getByLabel("Reason that excuses the lateness (if any)").fill("Invented: with the nurse");
  await visible(page.getByRole("button", { name: "Save attendance" })).click();
  await expect(byTestId(page, "flash")).toHaveText("Attendance saved.");
  await expect(row(page, "Late").getByTestId("minutes")).toHaveText(/^\d+ minutes late$/);
  expect(Number((await row(page, "Late").getByTestId("minutes").innerText()).split(" ")[0])).toBeGreaterThanOrEqual(5);
  await expect(row(page, "Missing").getByRole("radio", { name: "Absent", exact: true })).toBeChecked();
  await expect(byTestId(page, "lesson-state")).toHaveText(/^Recorded (on time|late)$/);
  // The teacher has no access to the checks.
  await page.goto("/en/lessons/building?building=B7");
  await expect(byTestId(page, "open-checks")).toHaveCount(0);
});

test("the supervisor is alerted, looks for the student and records the result; not found reaches the Principal", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, USERS.supervisor);
  await page.goto("/en/alerts");
  const alert = byTestId(page, "alert-check-L1").filter({ hasText: `Lesson Missing ${RUN}` });
  await expect(alert.getByTestId("alert-check")).toContainText("Period 8: In school this morning, but not in the lesson");
  await alert.getByRole("link", { name: "Open the lesson checks" }).click();
  const check = byTestId(page, `check-${pupil.Missing}-P8`);
  await check.getByLabel("Result").selectOption("In the clinic");
  await check.getByRole("button", { name: "Save the result" }).click();
  await expect(byTestId(page, "flash")).toHaveText("The result has been saved.");
  await expect(check.getByTestId("check-result")).toContainText("In the clinic");
  await expect(byTestId(page, "row-1A").getByTestId("cell-state").first()).toBeVisible();
  await page.goto("/en/alerts");
  await expect(byTestId(page, "user-name")).toBeVisible();
  await expect(alert).toHaveCount(0);

  // The result turns out to be wrong: the student is not in school.
  await page.goto(`/en/lessons/building?building=B7&date=${today}&saved=1`);
  await check.getByText("Correct the result").click();
  await check.getByLabel("Result").selectOption("Not found in school");
  await check.getByRole("button", { name: "Save the result" }).click();
  await expect(check.getByTestId("check-result")).toContainText("Not found in school");
  await switchTo(page, USERS.principal);
  await page.goto("/en/alerts");
  const urgent = byTestId(page, "alert-check-L3").filter({ hasText: `Lesson Missing ${RUN}` });
  await expect(urgent).toContainText("Not found in school");
  await urgent.getByRole("button", { name: "Acknowledge" }).click();
  await expect(urgent.getByTestId("acknowledged")).toBeVisible();
});

test("another teacher's lesson: opened as cover, and removed when opened by mistake", async ({ page }) => {
  const two = await api("teacher.two@nvs-dev.test");
  const { data: roster } = await two.rpc("lesson_roster", { p_date: today, p_class: "1A", p_period: 8, p_group: group("B") });
  const other = roster!.find((r) => r.student_no === pupil.Other)!;
  expect((await two.rpc("save_lesson_group", { p_class: "1A", p_period: 8, p_group: group("B"), p_students: [other.student_id] })).error).toBeNull();

  await signIn(page, USERS.teacher);
  const find = async () => {
    await page.goto("/en/lessons");
    await visible(page.locator("select[name=class]")).selectOption("1A");
    await visible(page.locator("select[name=period]")).selectOption("8");
    await visible(page.getByRole("button", { name: "Find the lesson" })).click();
    await byTestId(page, "cover-found").getByRole("button", { name: "I am covering this lesson" }).click();
    await expect(byTestId(page, "lesson-register").getByRole("listitem")).toHaveCount(1);
  };
  await find();
  await page.goto("/en/lessons");
  await card(page, "B").getByRole("button", { name: "Opened by mistake" }).click();
  await expect(byTestId(page, "flash")).toHaveText("The cover has been removed.");
  await expect(card(page, "B")).toHaveCount(0);
  await find();
  await visible(page.getByRole("button", { name: "Save attendance" })).click();
  await expect(byTestId(page, "flash")).toHaveText("Attendance saved.");
});

test("the building view, the A4 register and the Arabic pages; reception has no access", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Lesson attendance" })).click();
  await expect(byTestId(page, "row-1A")).toContainText(group("B"));
  await byTestId(page, "row-1A").getByRole("link", { name: "Lesson register (A4)" }).click();
  await expect(byTestId(page, "print-lessons")).toContainText("سجل حضور الحصص");
  await expect(byTestId(page, "print-lessons")).toContainText(`Lesson Late ${RUN}`);
  await expect(byTestId(page, "print-lessons")).toContainText("Covered by Test Teacher");
  await page.goto(`/ar/lessons/building?building=B7&date=${today}`);
  await expect(visible(page.getByRole("heading", { level: 1 }))).toHaveText("حضور الحصص");
  await page.goto(`/en/lessons/building?building=B6&date=${today}`);
  await expect(byTestId(page, "lesson-grid")).not.toContainText("5A");

  await switchTo(page, USERS.reception);
  for (const path of ["lessons", "admin/timetable"]) {
    await page.goto(`/en/${path}`);
    await expect(page).toHaveURL(/\/en\/not-authorised$/);
  }
  await page.goto("/en/lessons/building");
  await expect(byTestId(page, "lesson-grid")).toHaveCount(0);
});
