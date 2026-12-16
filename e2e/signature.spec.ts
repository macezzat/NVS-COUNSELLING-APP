import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import { ensureSignedUp, inventedSignature } from "../src/lib/signature/test-signatures";
import type { Database } from "../src/lib/supabase/types";
import { byTestId, openMenu, signIn, USERS, visible } from "./helpers";

// Development project only: the nurse's signature is taken away first (supabase/dev/test-helpers.sql).
config({ path: ".env.development.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (url.includes("tudrgzthchkaeekevvbu")) throw new Error("These tests need the development project.");

async function api(email: string) {
  const c = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: process.env.DEV_LOGIN_PASSWORD! });
  if (error) throw new Error(error.message);
  return c;
}
const reset = async () =>
  expect((await (await api("head.office@nvs-dev.test")).rpc("dev_reset_signature" as never, { p_email: "nurse@nvs-dev.test" } as never)).error).toBeNull();

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await ensureSignedUp(await api("nurse@nvs-dev.test"), "nurse@nvs-dev.test");
});

/** Signs in the box with the mouse, as a person would. */
async function draw(page: Page) {
  const canvas = byTestId(page, "signature-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(b.x + b.width * (0.15 + i * 0.016), b.y + b.height * (0.5 + 0.25 * Math.sin(i / 2.5)));
  await page.mouse.up();
}

test("the first sign-in: nothing opens before the signature and the texts", async ({ page }) => {
  test.setTimeout(180_000);
  await reset();
  await signIn(page, USERS.nurse);
  await expect(visible(page.getByRole("heading", { name: "Add your signature" }))).toBeVisible();
  for (const path of ["today", "alerts", "students"]) {
    await page.goto(`/en/${path}`);
    await expect(page).toHaveURL(/\/en\/signature$/);
  }
  const form = byTestId(page, "sign-up");
  const acceptAll = async () => {
    await expect(form.getByRole("checkbox")).toHaveCount(3);
    for (const box of await form.getByRole("checkbox").all()) await box.check();
  };
  await acceptAll();
  await form.getByRole("button", { name: "Save and continue" }).click();
  await expect(byTestId(page, "form-error")).toHaveText("Add your signature first.");

  await acceptAll();
  await draw(page);
  await expect(byTestId(page, "signature-preview")).toBeVisible();
  await form.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).not.toHaveURL(/signature/);

  await openMenu(page);
  await visible(page.getByRole("link", { name: "My signature", exact: true })).click();
  await expect(byTestId(page, "my-signature")).toBeVisible();
  await expect(byTestId(page, "accepted-texts").getByText("Accepted on")).toHaveCount(3);
});

test("a photo replaces it, in Arabic; the earlier one is kept", async ({ page }) => {
  await signIn(page, USERS.nurse);
  await page.goto("/ar/signature");
  await expect(visible(page.locator("html[dir=rtl] main"))).toBeVisible();
  await visible(page.getByText("استبدال توقيعي")).click();
  await visible(page.getByRole("button", { name: "استخدام صورة" })).click();
  await visible(page.locator('input[type="file"]')).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(inventedSignature("Photo")) });
  await expect(byTestId(page, "signature-preview")).toBeVisible();
  await visible(page.getByRole("button", { name: "حفظ التوقيع الجديد" })).click();
  await expect(byTestId(page, "flash")).toBeVisible();
  await expect(visible(page.getByText(/: 1$/))).toBeVisible();
});

test("the overview shows who is ready, a check code and the seals; not for a teacher", async ({ page }) => {
  await signIn(page, USERS.hrHead);
  await openMenu(page);
  await visible(page.getByRole("link", { name: "Staff signatures", exact: true })).click();
  await expect(byTestId(page, "signer").filter({ hasText: USERS.nurse })).toContainText("Ready");
  await expect(byTestId(page, "seals")).not.toBeEmpty();
  await visible(page.getByLabel("Check code")).fill("1-00000000");
  await visible(page.getByRole("button", { name: "Check", exact: true })).click();
  await expect(byTestId(page, "code-result")).toHaveText("No signed record has this code.");
  await page.context().clearCookies();
  await signIn(page, USERS.teacher);
  await page.goto("/en/admin/signatures");
  await expect(page).toHaveURL(/not-authorised/);
});
