import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, hasLocale } from "@/i18n/locales";

/** Pages open without signing in (after the language segment). */
const PUBLIC_PAGES = new Set(["sign-in", "not-authorised"]);

/**
 * 1. Send every page without a language prefix to /en or /ar.
 * 2. Refresh the Supabase session cookie, and send signed-out visitors to the sign-in page.
 *    This is only a first check: every page and action checks again on the server, and the
 *    database's access rules check every read and write.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first = "", second = ""] = pathname.split("/");

  if (!hasLocale(first)) {
    const prefersArabic = (request.headers.get("accept-language") ?? "").toLowerCase().startsWith("ar");
    request.nextUrl.pathname = `/${prefersArabic ? "ar" : defaultLocale}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(request.nextUrl);
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();

  if (!PUBLIC_PAGES.has(second) && !data?.claims.sub) {
    const url = request.nextUrl.clone();
    url.pathname = `/${first}/sign-in`;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  // Skip Next internals, API routes (sign-in callback and sign-out) and static files.
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
