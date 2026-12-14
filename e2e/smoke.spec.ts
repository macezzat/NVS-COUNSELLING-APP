import { expect, test } from "@playwright/test";
import { signIn, USERS } from "./helpers";

test("root goes to the English sign-in page when signed out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
});

test("Arabic sign-in page is right to left", async ({ page }) => {
  await page.goto("/ar/sign-in");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("تسجيل الدخول");
});

test("language switch keeps the page", async ({ page }) => {
  await page.goto("/en/sign-in");
  await page.getByRole("link", { name: "العربية" }).click();
  await expect(page).toHaveURL(/\/ar\/sign-in$/);
});

test("print preview is bilingual", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  await page.goto("/ar/print-preview");
  await expect(page.getByRole("columnheader", { name: "Class / الصف" })).toBeVisible();
});

test("unsupported language is not found", async ({ page }) => {
  await signIn(page, USERS.supervisor);
  const res = await page.goto("/fr");
  expect(res?.status()).toBe(404);
});
