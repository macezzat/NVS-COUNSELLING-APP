import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";
import { safeNext, signInErrorCode } from "@/lib/auth/callback-error";
import { createClient } from "@/lib/supabase/server";

/** Microsoft sign-in comes back here (through Supabase) with a one-time code. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const rawLang = searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const signIn = (error: string) => NextResponse.redirect(`${origin}/${lang}/sign-in?error=${error}`);

  const refused = signInErrorCode(searchParams);
  if (refused) return signIn(refused);

  const code = searchParams.get("code");
  if (!code) return signIn("unknown");
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return signIn("unknown");
  return NextResponse.redirect(`${origin}${safeNext(searchParams.get("next"), `/${lang}`)}`);
}
