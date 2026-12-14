import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";
import { createClient } from "@/lib/supabase/server";

const ERRORS = new Set(["staff_inactive", "not_on_staff_list"]);

/** Ends the session of someone whose access is closed, then shows the sign-in page with the reason. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const rawLang = searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const error = searchParams.get("error");
  const supabase = await createClient();
  await supabase.auth.signOut();
  const query = error && ERRORS.has(error) ? `?error=${error}` : "";
  return NextResponse.redirect(`${origin}/${lang}/sign-in${query}`);
}
