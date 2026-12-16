import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import { shiftWeek, weekStart } from "../src/lib/lessons/follow-up";
import type { Database } from "../src/lib/supabase/types";
import { byTestId, importTodaySetup, openMenu, signIn, today, USERS, visible } from "./helpers";

// Development project only, with the helpers of supabase/dev/test-helpers.sql: past weeks cannot be made
// through the app. Invented staff and pupils.
config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (url.includes("tudrgzthchkaeekevvbu")) throw new Error("These tests need the development project.");

test.describe.configure({ mode: "serial" });
const wd = new Date(`${today}T00:00:00Z`).getUTCDay();
const thisWeek = weekStart(today, [(wd + 2) % 7, (wd + 3) % 7]); // weekend of controlTestSheets()
const week = (n: number) => shiftWeek(thisWeek, -n);
let pupil = "";
let RUN = "";

async function api(email: string) {
  const c = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: process.env.DEV_LOGIN_PASSWORD! });
  if (error) throw new Error(error.message);
  return c;
}
async function dev(fn: string, args: object = {}) {
  const { error } = await (await api("head.office@nvs-dev.test")).rpc(fn as never, args as never);
  expect(error).toBeNull();
}
const missed = (teacher: string, weeksAgo: number, n: number) => dev("dev_missed_week", { p_teacher: teacher, p_week: week(weeksAgo), p_lessons: n, p_class: "1A", p_subject: "MATH" });
async function switchTo(page: Page, name: string) {
  await page.context().clearCookies();
  await signIn(page, name);
}
async function menu(page: Page, link: string) {
  await openMenu(page);
  await visible(page.getByRole("link", { name: link, exact: true })).click();
}

test.beforeAll(({}, info) => {
  RUN = `${Date.now().toString(36)}${info.project.name[0]}`.toUpperCase();
});

test("three lessons not recorded in a week: warning, explanation and review", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, USERS.head);
  await importTodaySetup(page);
  await dev("dev_clear_follow_up");
  await missed("teacher@nvs-dev.test", 2, 3);

  await switchTo(page, USERS.teacher);
  await page.goto("/en/alerts");
  const notice = byTestId(page, "notice-warning");
  await expect(notice).toContainText("You have received a warning: Written reminder");
  await notice.getByRole("link", { name: "Open" }).click();
  await expect(byTestId(page, "warning-level")).toHaveText("Level 1");
  await expect(byTestId(page, "warning-lessons").getByRole("listitem")).toHaveCount(3);
  await expect(byTestId(page, "cancel")).toHaveCount(0);
  await byTestId(page, "reply-form").getByRole("textbox").fill(`Invented explanation ${RUN}`);
  await visible(page.getByRole("button", { name: "Send" })).click();
  await expect(byTestId(page, "flash")).toHaveText("Saved.");
  await expect(byTestId(page, "warning-state")).toHaveText("Waiting for the head of department");
  // Receipt is confirmed on the page itself; that also closes the notice. Both actions are signed.
  await visible(page.getByRole("button", { name: "Confirm receipt" })).click();
  await expect(byTestId(page, "receipt")).toContainText("Received and read on");
  await expect(byTestId(page, "signed-lines").getByTestId("signature")).toHaveCount(2);
  await page.goto("/en/alerts");
  await expect(notice).toHaveCount(0);

  await switchTo(page, USERS.hod);
  await menu(page, "Staff warnings");
  await byTestId(page, "warnings").getByRole("link", { name: USERS.teacher }).click();
  await expect(byTestId(page, "reply")).toHaveText(`Invented explanation ${RUN}`);
  await byTestId(page, "outcome-form").getByRole("textbox").fill("Invented notes");
  await visible(page.getByRole("button", { name: "Save" })).click();
  await expect(byTestId(page, "outcome")).toHaveText("Explanation reviewed");
  await expect(byTestId(page, "warning-state")).toHaveText("Closed");

  await page.goto(`/en/lessons/missed?week=${week(2)}`);
  await expect(byTestId(page, "department-MATH").getByTestId("missed-row")).toHaveCount(3);
  await expect(byTestId(page, "by-teacher")).toContainText("Level 1");
  await visible(page.getByRole("link", { name: "Weekly list (A4)" })).click();
  await expect(byTestId(page, "print-missed")).toContainText("الحصص غير المسجلة");
});

test("the meeting with the Principal, the referral to HR and the printed warning; cancelling with a reason", async ({ page }) => {
  test.setTimeout(240_000);
  await missed("teacher@nvs-dev.test", 3, 3);
  await missed("teacher@nvs-dev.test", 4, 3);
  await signIn(page, USERS.hrHead);
  await menu(page, "Staff warnings");
  await expect(byTestId(page, "warning")).toHaveCount(1);
  await expect(byTestId(page, "warning")).toContainText("Level 3");

  await switchTo(page, USERS.principal);
  await page.goto("/en/warnings");
  await byTestId(page, "warning").filter({ hasText: "Level 3" }).getByRole("link").click();
  await byTestId(page, "outcome-form").getByLabel("Decision").selectOption("Referral to Human Resources");
  await byTestId(page, "outcome-form").getByRole("textbox").fill("Invented minutes");
  await visible(page.getByRole("button", { name: "Save" })).click();
  await expect(byTestId(page, "warning-state")).toHaveText("Waiting for Human Resources");
  await visible(page.getByRole("link", { name: "Print (A4)" })).click();
  await expect(byTestId(page, "print-warning")).toContainText("Referral to Human Resources");
  await expect(byTestId(page, "print-warning")).toContainText("اجتماع مع المدير");
  // Only the Principal has acted: one signature, and blank lines for the staff member and for HR.
  await expect(byTestId(page, "print-warning").getByRole("row").last()).toContainText("Human Resources");
  await expect(byTestId(page, "print-warning").getByRole("row").last().getByTestId("signature")).toHaveCount(0);
  await expect(byTestId(page, "print-warning").getByTestId("signature")).toHaveCount(1);

  await page.goto("/en/warnings");
  await byTestId(page, "warning").filter({ hasText: "Level 2" }).getByRole("link").click();
  await byTestId(page, "cancel").getByText("Cancel this warning").click();
  await byTestId(page, "cancel").getByLabel("Reason").fill("Invented: the network was down");
  await visible(page.getByRole("button", { name: "Cancel the warning" })).click();
  await expect(byTestId(page, "cancelled")).toContainText("Invented: the network was down");
  await expect(byTestId(page, "warning-state")).toHaveText("Cancelled, does not count");

  await switchTo(page, USERS.hrHead);
  await page.goto("/en/alerts");
  await byTestId(page, "notice-warning_hr").getByRole("link", { name: "Open" }).click();
  await byTestId(page, "hr-form").getByRole("textbox").fill("Invented action");
  await visible(page.getByRole("button", { name: "Save" })).click();
  await expect(byTestId(page, "warning-state")).toHaveText("Closed");
});

test("lateness marks: both the head of department and the vice principal decide", async ({ page }) => {
  test.setTimeout(240_000);
  const { data, error } = await (await api("registration@nvs-dev.test")).rpc("save_student", {
    p_student_no: null,
    p_data: { nameEn: `Marks Pupil ${RUN}`, nameAr: "طالب تجريبي للدرجات", classCode: "1A", bus: false, status: "enrolled", guardians: [] },
  });
  expect(error).toBeNull();
  pupil = data as string;
  await dev("dev_lates", { p_student_no: pupil, p_subject: "MATH", p_until: shiftWeek(today, -1), p_count: 4 });
  const row = (n: number) => byTestId(page, `deduction-${pupil}-${n}`);

  await signIn(page, USERS.hod);
  await menu(page, "Lateness marks");
  for (const n of [3, 4]) await row(n).getByRole("checkbox").check();
  await byTestId(page, "to-decide").getByRole("button", { name: "Approve the ticked" }).click();
  await expect(byTestId(page, "flash")).toHaveText("Your decision has been saved.");
  await expect(row(3).getByTestId("deduction-state")).toHaveText("Waiting");

  await switchTo(page, USERS.vicePrincipal);
  await page.goto("/en/lessons/marks");
  await row(3).getByRole("checkbox").check();
  await byTestId(page, "to-decide").getByRole("button", { name: "Approve the ticked" }).click();
  await expect(row(3).getByTestId("deduction-state")).toHaveText("Approved");
  await row(4).getByRole("checkbox").check();
  await byTestId(page, "to-decide").getByRole("button", { name: "Reject the ticked" }).click();
  await expect(byTestId(page, "form-error")).toHaveText("Write the reason.");
  await row(4).getByRole("checkbox").check();
  await byTestId(page, "to-decide").getByLabel("Reason (needed to reject)").fill("Invented: the bus was late");
  await byTestId(page, "to-decide").getByRole("button", { name: "Reject the ticked" }).click();
  await expect(row(4).getByTestId("deduction-state")).toHaveText("Rejected");
  await visible(page.getByRole("link", { name: "Approved deductions (A4)" })).click();
  const line = byTestId(page, "print-marks").getByRole("row").filter({ hasText: pupil });
  await expect(line).toContainText("0.25");
});

test("subject attendance for the building, on the student page and in Arabic", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await menu(page, "Subject attendance");
  await visible(page.getByLabel("Only students who reached a limit")).uncheck();
  await visible(page.getByRole("button", { name: "Show" })).click();
  await expect(byTestId(page, `subject-${pupil}-MATH`).getByTestId("late")).toHaveText("4");
  await byTestId(page, `subject-${pupil}-MATH`).getByRole("link").click();
  await expect(byTestId(page, `subject-${pupil}-MATH`).getByTestId("late")).toHaveText("4");
  await page.goto("/ar/lessons/subjects?building=B6");
  await expect(visible(page.getByRole("heading", { level: 1 }))).toHaveText("الحضور حسب المادة");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the substitutions officer records and removes a teacher's absence; others have no access", async ({ page }) => {
  await signIn(page, USERS.substitutions);
  await menu(page, "Teacher absences");
  const form = byTestId(page, "teacher-absence-form");
  await form.getByLabel("Teacher").selectOption(USERS.teacherTwo);
  await form.getByLabel("Reason").fill(`Invented ${RUN}`);
  await form.getByRole("button", { name: "Record the absence" }).click();
  await expect(byTestId(page, "flash")).toHaveText("The change has been saved.");
  const item = byTestId(page, "teacher-absences").getByRole("listitem").filter({ hasText: `Invented ${RUN}` });
  await expect(item).toContainText(USERS.teacherTwo);
  await item.getByRole("button", { name: "Remove" }).click();
  await expect(item).toHaveCount(0);

  await switchTo(page, USERS.reception);
  for (const path of ["lessons/missed", "warnings", "lessons/marks", "lessons/subjects"]) {
    await page.goto(`/en/${path}`);
    await expect(byTestId(page, "no-access")).toBeVisible();
  }
  await page.goto("/en/admin/teacher-absences");
  await expect(page).toHaveURL(/\/en\/not-authorised$/);
  await dev("dev_clear_follow_up");
});
