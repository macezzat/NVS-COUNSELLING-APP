"use server";

import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { getCurrentUser } from "@/lib/auth/session";
import { checkSignature } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";

const KNOWN = ["image_type", "image_size", "texts_required", "signature_missing", "not_authorised"];

/** Adds or replaces the signed-in person's own signature and records the texts they accepted (app.sign_up checks again). */
export async function saveSignature(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/sign-in`);
  const fail = (code: string): never => redirect(`/${lang}/signature?error=${code}`);

  const image = String(form.get("image") ?? "");
  if (!image && form.get("needs_image")) fail("image_missing");
  if (image) {
    if (image.length > 300_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) fail("image_type");
    const problem = checkSignature(new Uint8Array(Buffer.from(image, "base64")));
    if (problem) fail(problem);
  }
  const { error } = await (await createClient()).rpc("sign_up", {
    p_image: image || null,
    p_method: image ? (form.get("method") === "photo" ? "photo" : "drawn") : null,
    p_texts: form.getAll("text").map(String),
    p_language: lang,
  });
  if (error) fail(KNOWN.includes(error.message) ? error.message : "invalid");
  // The first time, straight on to the app; later, back to the person's own signature page.
  redirect(user.signed ? `/${lang}/signature?saved=1` : `/${lang}`);
}
