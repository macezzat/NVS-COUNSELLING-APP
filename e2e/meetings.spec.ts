import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import { shiftWeek, weekStart } from "../src/lib/lessons/follow-up";
import { nextDate } from "../src/lib/meetings/rules";
import type { Database } from "../src/lib/supabase/types";
import { byTestId, importTodaySetup, openMenu, signIn, today, USERS, visible } from "./helpers";

// Development project only, with the helpers of supabase/dev/test-helpers.sql. Invented staff.
config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (url.includes("tudrgzthchkaeekevvbu")) throw new Error("These tests need the development project.");

test.describe.configure({ mode: "serial" });
const wd = new Date(`${today}T00:00:00Z`).getUTCDay();
const weekend = [(wd + 2) % 7, (wd + 3) % 7]; // weekend of controlTestSheets()
const day = nextDate(today, 7); // the same weekday as today, so a school day

async function dev(fn: string, args: object = {}) {
  const c = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await c.auth.signInWithPassword({ email: "head.office@nvs-dev.test", password: process.env.DEV_LOGIN_PASSWORD! })).error).toBeNull();
  expect((await c.rpc(fn as never, args as never)).error).toBeNull();
}
async function switchTo(page: Page, name: string) {
  await page.context().clearCookies();
  await signIn(page, name);
}
const button = (page: Page, name: string) => visible(page.getByRole("button", { name, exact: true }));
const status = (page: Page) => byTestId(page, "meeting-status");
async function invite(page: Page, name: string) {
  await visible(page.getByLabel("Search by name or post")).fill(name);
  await button(page, `Add: ${name}`).click();
}
/** Opens a notice of this kind from the Alerts page. */
async function openNotice(page: Page, kind: string) {
  await page.goto("/en/alerts");
  await byTestId(page, `notice-${kind}`).first().getByRole("link", { name: "Open" }).click();
  await expect(status(page)).toBeVisible();
}
const idOf = (page: Page) => /meetings\/([0-9a-f-]{36})/.exec(page.url())![1];

test("a request, another time, approval, and the meeting in both calendars", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, USERS.head);
  await importTodaySetup(page);
  await dev("dev_clear_meetings");
  await openMenu(page);
  await visible(page.getByRole("link", { name: "My calendar", exact: true })).click();
  await visible(page.getByRole("link", { name: "New meeting" })).click();
  await visible(page.getByLabel("Subject")).fill("Invented subject");
  await visible(page.getByLabel("Place")).fill("Room 1");
  await invite(page, USERS.teacher);
  await button(page, "Show free times").click();
  await byTestId(page, "free-times").getByRole("button").first().click();
  await expect(visible(page.getByLabel("Date", { exact: true }))).not.toHaveValue("");
  await expect(byTestId(page, "chosen")).toContainText("Free");
  await button(page, "Send the request").click();
  await expect(byTestId(page, "flash")).toHaveText("The request has been sent.");
  await expect(status(page)).toHaveText("Waiting for approval");
  await expect(byTestId(page, "people")).toContainText("not opened yet");

  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_request");
  await expect(byTestId(page, "my-day")).toBeVisible();
  const suggest = byTestId(page, "suggest");
  await suggest.locator("summary").click();
  await suggest.getByLabel("Time 1: Date").fill(day);
  await suggest.getByLabel("Time 1: Time").fill("11:10");
  await suggest.getByRole("button", { name: "Send" }).click();
  await expect(byTestId(page, "answered")).toContainText("Asked for another time");

  await switchTo(page, USERS.head);
  await openNotice(page, "meeting_answer");
  await byTestId(page, "suggestions").getByRole("button", { name: "Use this time" }).click();
  await expect(byTestId(page, "meeting-time")).toContainText("11:10");
  await expect(status(page)).toHaveText("Waiting for approval");

  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_moved");
  await button(page, "Approve").click();
  await expect(status(page)).toHaveText("Confirmed");
  await expect(byTestId(page, "signed-lines").getByTestId("signature")).toHaveCount(2);
  const id = idOf(page);
  const file = await page.request.get(`/api/calendar?lang=en&meeting=${id}`);
  expect(await file.text()).toContain(`DTSTART:${day.replaceAll("-", "")}T081000Z`);

  for (const name of [USERS.teacher, USERS.head]) {
    await switchTo(page, name);
    await page.goto(`/en/calendar?date=${day}`);
    await expect(byTestId(page, "entry-meeting-confirmed")).toContainText("Invented subject");
    expect((await page.request.get("/api/calendar?lang=en")).headers()["content-type"]).toContain("text/calendar");
  }
  // Others do not see it.
  await switchTo(page, USERS.hrHead);
  await page.goto(`/en/meetings/${id}`);
  await expect(byTestId(page, "no-access")).toBeVisible();
});

test("declining with a reason, making somebody optional, and cancelling", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, USERS.head);
  await page.goto("/en/meetings/new");
  await visible(page.getByLabel("Subject")).fill("Invented second subject");
  await visible(page.getByLabel("Place")).fill("Room 2");
  await invite(page, USERS.teacher);
  await invite(page, USERS.nurse);
  await visible(page.getByLabel("Date", { exact: true })).fill(day);
  await visible(page.getByLabel("Time", { exact: true })).fill("11:10");
  await expect(byTestId(page, "busy-note")).toContainText(USERS.teacher);
  // The organiser has a confirmed meeting then: refused, and the form keeps what was typed.
  await button(page, "Send the request").click();
  await expect(byTestId(page, "form-error")).toContainText("already a confirmed meeting");
  await expect(visible(page.getByLabel("Subject"))).toHaveValue("Invented second subject");
  await visible(page.getByLabel("Time", { exact: true })).fill("12:30");
  await button(page, "Send the request").click();
  await expect(status(page)).toHaveText("Waiting for approval");

  await switchTo(page, USERS.nurse);
  await openNotice(page, "meeting_request");
  await byTestId(page, "decline").locator("summary").click();
  await byTestId(page, "decline").getByLabel("Reason").fill("Invented reason");
  await byTestId(page, "decline").getByRole("button", { name: "Decline" }).click();
  await expect(byTestId(page, "answered")).toContainText("Declined");

  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_request");
  await expect(byTestId(page, "people")).not.toContainText("Invented reason");
  await button(page, "Approve").click();
  await expect(status(page)).toHaveText("Waiting for approval");

  await switchTo(page, USERS.head);
  await openNotice(page, "meeting_answer");
  await expect(byTestId(page, "people")).toContainText("Invented reason");
  await button(page, `Make optional: ${USERS.nurse}`).click();
  await expect(status(page)).toHaveText("Confirmed");
  await byTestId(page, "cancel").locator("summary").click();
  await byTestId(page, "cancel").getByRole("textbox").fill("Invented cancelling");
  await byTestId(page, "cancel").getByRole("button", { name: "Cancel the meeting" }).click();
  await expect(status(page)).toHaveText("Cancelled");
  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_cancelled");
  await expect(visible(page.getByText("Reason: Invented cancelling"))).toBeVisible();
});

test("a meeting about an escalation: final time, printed notice", async ({ page }) => {
  test.setTimeout(240_000);
  await dev("dev_clear_meetings");
  await dev("dev_clear_follow_up");
  for (const n of [4, 3, 2]) await dev("dev_missed_week", { p_teacher: "teacher@nvs-dev.test", p_week: shiftWeek(weekStart(today, weekend), -n), p_lessons: 3, p_class: "1A", p_subject: "MATH" });
  await signIn(page, USERS.principal);
  await page.goto("/en/alerts");
  await byTestId(page, "notice-warning_issued").filter({ hasText: "Meeting with the Principal" }).getByRole("link", { name: "Open" }).click();
  await byTestId(page, "warning-meeting").getByRole("link", { name: "Schedule the meeting" }).click();
  await visible(page.getByLabel("Place")).fill("Principal's office");
  await visible(page.getByLabel("Date", { exact: true })).fill(day);
  await visible(page.getByLabel("Time", { exact: true })).fill("09:00");
  await button(page, "Send the request").click();
  await expect(status(page)).toHaveText("Waiting for approval");
  await expect(byTestId(page, "final-form")).toHaveCount(0);

  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_request");
  await expect(byTestId(page, "decline")).toHaveCount(0);
  const suggest = byTestId(page, "suggest");
  await suggest.locator("summary").click();
  await suggest.getByLabel("Reason (needed)").fill("Invented reason for another time");
  await suggest.getByRole("button", { name: "Send" }).click();
  await expect(byTestId(page, "answered")).toContainText("Asked for another time");

  await switchTo(page, USERS.principal);
  await openNotice(page, "meeting_answer");
  const final = byTestId(page, "final-form");
  await final.getByLabel("Time", { exact: true }).fill("13:40");
  await final.getByRole("button", { name: "Set the final time" }).click();
  await expect(status(page)).toHaveText("Final time set");
  const id = idOf(page);

  await switchTo(page, USERS.teacher);
  await openNotice(page, "meeting_final");
  await button(page, "Confirm that I will attend").click();
  await expect(byTestId(page, "answered")).toContainText("Approved");
  await page.goto(`/en/meetings/${id}/print`);
  const sheet = byTestId(page, "print-meeting");
  await expect(sheet).toContainText("Notice of Meeting");
  await expect(sheet).toContainText("إشعار باجتماع");
  await expect(sheet).toContainText("6 days");
  await expect(byTestId(page, "print-earlier")).toContainText("Invented reason for another time");
  await expect(sheet.getByTestId("signature")).toHaveCount(2);
  await switchTo(page, USERS.hrHead);
  await page.goto(`/en/meetings/${id}`);
  await expect(status(page)).toHaveText("Final time set");
  await visible(page.getByRole("link", { name: "Open the escalation" })).click();
  await expect(byTestId(page, "warning-meeting")).toContainText("13:40");
});

test("the calendar in Arabic, and a time kept free", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, USERS.teacher);
  await page.goto(`/ar/calendar?date=${day}`);
  await expect(visible(page.getByRole("heading", { name: "تقويمي" }))).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const keep = byTestId(page, "keep-free");
  await keep.locator("summary").click();
  await keep.getByLabel("التاريخ").fill(day);
  await keep.getByLabel("من", { exact: true }).fill("07:30");
  await keep.getByLabel("إلى", { exact: true }).fill("07:45");
  await keep.getByLabel("ملاحظة خاصة (اختياري)").fill("ملاحظة مخترعة");
  await keep.getByRole("button", { name: "حفظ" }).click();
  const own = byTestId(page, "entry-own");
  await expect(own).toContainText("ملاحظة مخترعة");
  await expect(byTestId(page, "entry-meeting-confirmed")).toContainText("اجتماع بشأن تصعيد");
  // The page fits the screen: no sideways scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await own.getByRole("button", { name: "حذف" }).click();
  await expect(own).toHaveCount(0);
  await dev("dev_clear_meetings");
  await dev("dev_clear_follow_up");
});
