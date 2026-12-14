"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { createClient } from "@/lib/supabase/server";
import { devLogin } from "./config";
import { normaliseEmail } from "./staff-gate";

const localeFrom = (form: FormData) => {
  const value = String(form.get("lang") ?? "en");
  return hasLocale(value) ? value : "en";
};

/** Development only: sign in as an invented test staff member (password from .env.development.local). */
export async function devSignIn(form: FormData) {
  const lang = localeFrom(form);
  const password = process.env.DEV_LOGIN_PASSWORD;
  if (!devLogin || !password) redirect(`/${lang}/sign-in?error=dev_failed`);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: normaliseEmail(String(form.get("email") ?? "")), password });
  if (error) redirect(`/${lang}/sign-in?error=dev_failed`);
  redirect(`/${lang}`);
}

/** Signs out (the database records it in the audit log when the session ends). */
export async function signOut(form: FormData) {
  const lang = localeFrom(form);
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${lang}/sign-in`);
}
