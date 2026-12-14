"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { audit } from "@/lib/audit";
import { auth, devLogin } from "./auth";
import { getCurrentUser } from "./session";

const localeFrom = (form: FormData) => {
  const value = String(form.get("lang") ?? "en");
  return hasLocale(value) ? value : "en";
};

/** Development only: sign in as an invented test user with the password from .env. */
export async function devSignIn(form: FormData) {
  const lang = localeFrom(form);
  const password = process.env.DEV_LOGIN_PASSWORD;
  if (!devLogin || !password) redirect(`/${lang}/sign-in?error=dev_failed`);
  try {
    await auth.api.signInEmail({
      body: { email: String(form.get("email") ?? ""), password },
      headers: await headers(),
    });
  } catch {
    redirect(`/${lang}/sign-in?error=dev_failed`);
  }
  redirect(`/${lang}`);
}

export async function signOut(form: FormData) {
  const lang = localeFrom(form);
  const user = await getCurrentUser();
  await auth.api.signOut({ headers: await headers() });
  if (user) await audit({ action: "sign_out", entity: "User", entityId: user.id, userId: user.id });
  redirect(`/${lang}/sign-in`);
}
