import { expect, test, type Page } from "@playwright/test";
import { buildXlsx, inventedSheets } from "../src/lib/setup/test-workbook";
import { byTestId, openMenu, signIn, USERS, visible } from "./helpers";

// Invented workbook only (src/lib/setup/test-workbook.ts), development project only.
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function upload(page: Page, name: string, buffer: Buffer) {
  await visible(page.getByLabel("Workbook file (.xlsx, up to 5 MB)")).setInputFiles({ name, mimeType: XLSX, buffer });
  await visible(page.getByRole("button", { name: "Check the workbook" })).click();
  await expect(byTestId(page, "batch")).toContainText(name);
}

test("Head of Office imports the year setup workbook, views it and keeps the year current", async ({ page }) => {
  await signIn(page, USERS.head);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Year setup" })).click();
  await expect(visible(page.getByRole("heading", { name: "Year setup", level: 1 }))).toBeVisible();

  // A file that is not a workbook: an error, nothing to apply.
  await upload(page, "not-a-workbook.xlsx", Buffer.from("not a workbook"));
  await expect(byTestId(page, "has-errors")).toBeVisible();
  await expect(byTestId(page, "issue-error")).toContainText("not an Excel workbook");
  await expect(visible(page.getByRole("button", { name: "Apply this import" }))).toHaveCount(0);

  // The invented workbook: a warning (school days differ), counts, then apply.
  await upload(page, "invented-setup.xlsx", Buffer.from(buildXlsx(inventedSheets())));
  await expect(byTestId(page, "batch-status")).toHaveText("Checked, not applied");
  await expect(byTestId(page, "issues")).toContainText("The workbook says 190 school days");
  await expect(byTestId(page, "counts")).toContainText("Classes: 3");
  await visible(page.getByRole("button", { name: "Apply this import" })).click();
  await expect(byTestId(page, "flash")).toHaveText("The import has been applied.");
  await expect(byTestId(page, "batch-status")).toHaveText("Applied");
  await expect(byTestId(page, "summary")).toContainText("Roles assigned");

  // Re-import with one change: only that class shows as changed.
  const sheets = inventedSheets();
  const row = sheets.Classes.find((r) => r[0] === "5A")!;
  row[5] = 21;
  await upload(page, "invented-setup-changed.xlsx", Buffer.from(buildXlsx(sheets)));
  const classes = byTestId(page, "diff-classes");
  await expect(classes.locator("summary")).toHaveCount(1); // only "Changed" has rows
  await classes.locator("summary").click();
  await expect(classes).toContainText("5A");
  await expect(byTestId(page, "diff-bells")).toContainText("No change");

  // The year stays current (one current year; making it current again is offered for other years only).
  await expect(byTestId(page, "year-2026-2027").getByTestId("current-badge")).toBeVisible();

  // The imported year, in English and in Arabic.
  await page.goto("/en/year?tab=buildings");
  await expect(byTestId(page, "buildings")).toContainText("Building 7");
  await expect(byTestId(page, "classes")).toContainText("1A");
  await page.goto("/en/year?tab=routine");
  await expect(byTestId(page, "routine")).toContainText("ASM_START");
  await page.goto("/ar/year?tab=bells");
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText("العام الدراسي");
  await expect(byTestId(page, "bells")).toContainText("الجدول B");
  await page.goto("/en/year/print");
  await expect(byTestId(page, "print-dates")).toContainText("Key dates / التواريخ الرئيسية");
  await expect(byTestId(page, "print-routine")).toBeVisible();
});

test("a supervisor sees the school year but cannot open Year setup", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await expect(visible(page.getByRole("link", { name: "School year" }))).toBeVisible();
  await expect(visible(page.getByRole("link", { name: "Year setup" }))).toHaveCount(0);
  await page.goto("/en/admin/year-setup");
  await expect(page).toHaveURL(/\/en\/not-authorised$/);
  await page.goto("/en/year?tab=targets");
  await expect(byTestId(page, "targets")).toContainText("RATE_ABSENCE");
});
