import { expect, test } from "@playwright/test";
import { byTestId, openMenu, signIn, USERS, visible } from "./helpers";

test("signed-out visitors are sent to sign-in from any page", async ({ page }) => {
  await page.goto("/en/admin/staff");
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await page.goto("/ar/print-preview");
  await expect(page).toHaveURL(/\/ar\/sign-in$/);
});

test("supervisor sees name, role and building", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await expect(byTestId(page, "my-roles")).toContainText("Building supervisor · B7");
  await visible(page.getByRole("link", { name: "العربية" })).click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(byTestId(page, "user-name")).toHaveText("مشرف المبنى 7 (تجريبي)");
  await expect(byTestId(page, "my-roles")).toContainText("مشرف المبنى · B7");
});

test("supervisor cannot open Staff and roles", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await openMenu(page);
  await expect(visible(page.getByRole("link", { name: "Home" }))).toBeVisible();
  await expect(visible(page.getByRole("link", { name: "Staff and roles" }))).toHaveCount(0);
  await page.goto("/en/admin/staff");
  await expect(page).toHaveURL(/\/en\/not-authorised$/);
});

test("Head of Office adds a staff member, assigns and ends a role", async ({ page }) => {
  const email = `new.staff.${Date.now()}@nvs-dev.test`;
  await signIn(page, USERS.head);
  await page.goto("/en/admin/staff");

  await visible(page.getByLabel("School email")).fill(email);
  await visible(page.getByLabel("Name (English)")).fill("Test New Staff");
  await visible(page.getByLabel("Name (Arabic)")).fill("موظف جديد (تجريبي)");
  await visible(page.getByRole("button", { name: "Add", exact: true })).click();
  await expect(byTestId(page, "flash")).toHaveText("Saved.");

  const card = byTestId(page, `staff-${email}`);
  await card.getByLabel("Role").selectOption("SOCIAL_COUNSELLOR");
  await card.getByLabel("Building (optional, e.g. B7)").fill("b5");
  await card.getByRole("button", { name: "Assign role" }).click();
  await expect(card).toContainText("Social counsellor · B5");

  await card.getByRole("button", { name: "End" }).click();
  await expect(card).not.toContainText("Social counsellor · B5");

  await visible(page.getByLabel("School email")).fill(email);
  await visible(page.getByLabel("Name (English)")).fill("Duplicate");
  await visible(page.getByRole("button", { name: "Add", exact: true })).click();
  await expect(byTestId(page, "form-error")).toContainText("already on the list");
});

test("closing access signs the person out and refuses sign-in; restoring works", async ({ browser }) => {
  const coverContext = await browser.newContext();
  const headContext = await browser.newContext();
  const cover = await coverContext.newPage();
  const head = await headContext.newPage();
  const coverCard = byTestId(head, "staff-cover.b8@nvs-dev.test");

  try {
    await signIn(cover, USERS.cover);
    await signIn(head, USERS.head);
    await head.goto("/en/admin/staff");
    await coverCard.getByRole("button", { name: "Close access" }).click();
    await expect(coverCard).toContainText("Inactive");

    await cover.goto("/en");
    await expect(cover).toHaveURL(/\/en\/sign-in/);
    // Inactive staff are not offered in the development list either.
    await expect(visible(cover.getByRole("button", { name: `Sign in as ${USERS.cover}` }))).toHaveCount(0);
    // A direct sign-in attempt with the right password is refused (no session is created).
    expect(process.env.DEV_LOGIN_PASSWORD, "DEV_LOGIN_PASSWORD must be set for this check").toBeTruthy();
    const attempt = await cover.request.post("/api/auth/sign-in/email", {
      headers: { origin: new URL(cover.url()).origin },
      data: { email: "cover.b8@nvs-dev.test", password: process.env.DEV_LOGIN_PASSWORD },
    });
    expect(attempt.ok()).toBe(false);
    await cover.goto("/en");
    await expect(cover).toHaveURL(/\/en\/sign-in/);
  } finally {
    await head.goto("/en/admin/staff");
    const restore = coverCard.getByRole("button", { name: "Restore access" });
    if (await restore.count()) {
      await restore.click();
      await expect(coverCard).toContainText("Active");
    }
    await coverContext.close();
    await headContext.close();
  }
  const again = await browser.newPage();
  await signIn(again, USERS.cover);
  await again.close();
});

test("app administrator manages staff", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/en/admin/staff");
  await expect(visible(page.getByRole("heading", { level: 1 }))).toHaveText("Staff and roles");
});

test("Head of Office cannot close their own access", async ({ page }) => {
  await signIn(page, USERS.head);
  await page.goto("/en/admin/staff");
  await byTestId(page, "staff-head.office@nvs-dev.test").getByRole("button", { name: "Close access" }).click();
  await expect(byTestId(page, "form-error")).toHaveText("You cannot close your own access.");
});

test("sign out ends the session", async ({ page }) => {
  await signIn(page, USERS.principal);
  await openMenu(page);
  await visible(page.getByRole("button", { name: "Sign out" })).click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await page.goto("/en");
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});

test("menu leads to Staff and roles and marks the current page", async ({ page }) => {
  await signIn(page, USERS.head);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Staff and roles" })).click();
  await expect(page).toHaveURL(/\/en\/admin\/staff$/);
  await openMenu(page);
  await expect(visible(page.getByRole("link", { name: "Staff and roles" }))).toHaveAttribute("aria-current", "page");
});
