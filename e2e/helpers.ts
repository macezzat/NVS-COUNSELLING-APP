import { expect, type Locator, type Page } from "@playwright/test";

/** Invented test staff (src/lib/auth/test-staff.ts) on the development Supabase project. */
export const USERS = {
  head: "Test Head of Office",
  principal: "Test Principal",
  supervisor: "Test Supervisor B7",
  admin: "Test App Administrator",
  cover: "Test Cover B8",
  substitutions: "Test Substitutions Officer",
  teacher: "Test Teacher",
  registration: "Test Registration Officer",
  reception: "Test Receptionist",
} as const;

/**
 * Next (cache components) keeps recently visited pages mounted but hidden, so the same
 * element can exist twice. Tests look at the visible page only.
 */
export const visible = (locator: Locator) => locator.filter({ visible: true });
export const byTestId = (page: Page, id: string) => visible(page.getByTestId(id));

/** Development sign-in from the English sign-in page. */
export async function signIn(page: Page, name: string) {
  await page.goto("/en/sign-in");
  await visible(page.getByRole("button", { name: `Sign in as ${name}`, exact: true })).click();
  await expect(byTestId(page, "user-name")).toHaveText(name);
}

/** On phones the side menu folds into a "Menu" button; open it. Does nothing on desktop. */
export async function openMenu(page: Page) {
  await expect(byTestId(page, "user-name")).toBeVisible(); // page content has streamed in
  const button = visible(page.getByRole("button", { name: "Menu", exact: true }));
  if ((await button.count()) > 0) {
    await button.click();
    await expect(visible(page.getByRole("button", { name: "Close", exact: true }))).toBeVisible();
  }
}
