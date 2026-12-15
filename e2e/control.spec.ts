import { expect, test, type Page } from "@playwright/test";
import { buildXlsx, controlTestSheets } from "../src/lib/setup/test-workbook";
import { byTestId, openMenu, signIn, USERS, visible } from "./helpers";

// Invented data only, development project only. Today's tasks depend on the clock (states are
// worked out from the bell times), so the tests accept the states the time of day gives.
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain" }).format(new Date());
const STATES = /^(Due|Done on time|Done late|Missed|Excused)$/;

async function importTodaySetup(page: Page) {
  await page.goto("/en/admin/year-setup");
  await visible(page.getByLabel("Workbook file (.xlsx, up to 5 MB)")).setInputFiles({
    name: "control-setup.xlsx",
    mimeType: XLSX,
    buffer: Buffer.from(buildXlsx(controlTestSheets(today))),
  });
  await visible(page.getByRole("button", { name: "Check the workbook" })).click();
  await expect(byTestId(page, "batch")).toContainText("control-setup.xlsx");
  const apply = visible(page.getByRole("button", { name: "Apply this import" }));
  if (await apply.count()) {
    await apply.click();
    await expect(byTestId(page, "flash")).toHaveText("The import has been applied.");
  }
}

test.describe.configure({ mode: "serial" });

test("Head of Office sees every building, the day's timeline and acknowledges an alert", async ({ page }) => {
  await signIn(page, USERS.head);
  await importTodaySetup(page); // makes today a school day in the invented year

  await openMenu(page);
  await visible(page.getByRole("link", { name: "All buildings" })).click();
  await expect(visible(page.getByRole("heading", { name: "All buildings", level: 1 }))).toBeVisible();
  await expect(byTestId(page, "row-B7")).toBeVisible();
  await expect(byTestId(page, "row-B6")).toBeVisible();

  await page.goto("/en/today?building=B7");
  await expect(byTestId(page, "task-17")).toContainText("17.");
  await expect(byTestId(page, "task-17").getByTestId("state")).toHaveText(STATES);
  await expect(byTestId(page, "task-40")).toContainText("Arrives with its form (step 11)");
  // An earlier day is read only: no Confirm button. (Today the Head of Office may confirm a due
  // task, as building.write holds for every building, so that depends on the time of day.)
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/en/today?building=B7&date=${yesterday}`);
  await expect(byTestId(page, "timeline").getByRole("button", { name: "Confirm" })).toHaveCount(0);

  await page.goto("/en/alerts");
  await expect(visible(page.getByRole("heading", { name: "Alerts", level: 1 }))).toBeVisible();
  const ack = visible(page.getByRole("button", { name: "Acknowledge" }));
  if (await ack.count()) {
    await ack.first().click();
    await expect(byTestId(page, "acknowledged").first()).toContainText("Acknowledged at");
  } else {
    // Before 6:50 am there is nothing for the Head of Office yet; otherwise all are acknowledged.
    expect((await byTestId(page, "acknowledged").count()) + (await byTestId(page, "no-alerts").count())).toBeGreaterThan(0);
  }

  await page.goto("/ar/control");
  await expect(visible(page.getByRole("heading", { level: 1 }))).toHaveText("جميع المباني");
});

test("supervisor sees their building's day, confirms what is due, and prints the sheet", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Today" })).click();
  const arrival = byTestId(page, "task-17");
  await expect(arrival).toBeVisible();
  const confirm = arrival.getByRole("button", { name: "Confirm" });
  if (await confirm.count()) {
    await confirm.click();
    await expect(byTestId(page, "flash")).toHaveText("Saved.");
    await expect(byTestId(page, "task-17").getByTestId("state")).toHaveText(/^Done (on time|late)$/);
  } else {
    await expect(arrival.getByTestId("state")).toHaveText(/^(Done on time|Done late|Missed|Excused)$/);
  }
  // Only the supervisor's own building.
  await page.goto("/en/today?building=B6");
  await expect(visible(page.getByRole("heading", { level: 2 }))).toContainText("Building 7");

  await page.goto(`/en/today/print?building=B7&date=${today}`);
  await expect(byTestId(page, "print-day")).toContainText("Daily control sheet");
  await expect(byTestId(page, "print-day")).toContainText("كشف المتابعة اليومية");

  await page.goto("/ar/today");
  await expect(visible(page.getByRole("heading", { level: 1 }))).toHaveText("اليوم");
});

test("substitutions officer records an absence with cover; the cover sees the building's tasks", async ({ page }) => {
  await signIn(page, USERS.substitutions);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Absence and cover" })).click();
  await expect(visible(page.getByRole("heading", { name: "Absence and cover", level: 1 }))).toBeVisible();

  const b6 = byTestId(page, "absence-B6").filter({ hasText: today });
  if ((await b6.count()) === 0) {
    const form = byTestId(page, "absence-form");
    await form.getByLabel("Supervisor").selectOption({ label: (await form.getByRole("option", { name: /^B6:/ }).textContent())! });
    await form.getByLabel("Reason").fill("Invented test absence");
    await form.getByRole("button", { name: "Record absence" }).click();
    await expect(byTestId(page, "flash")).toHaveText("Saved.");
  }
  const absence = byTestId(page, "absence-B6").filter({ hasText: today });
  if ((await absence.getByTestId("cover-name").count()) === 0) {
    await absence.getByLabel("Choose the cover").selectOption({ label: USERS.teacher });
    await absence.getByRole("button", { name: "Assign cover" }).click();
    await expect(byTestId(page, "flash")).toHaveText("Saved.");
  }
  await expect(byTestId(page, "absence-B6").filter({ hasText: today }).getByTestId("cover-name")).toContainText(USERS.teacher);

  // The cover now works in Building 6 today.
  await page.context().clearCookies(); // sign in as the cover
  await signIn(page, USERS.teacher);
  await page.goto("/en/today");
  await expect(visible(page.getByRole("heading", { level: 2 }))).toContainText("Building 6");
  await expect(byTestId(page, "absence")).toContainText("Cover assigned at");
  await expect(byTestId(page, "task-39").getByTestId("state")).toHaveText(STATES);
});
