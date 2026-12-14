import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { defaultLocale, hasLocale } from "@/i18n/locales";

/** Pages open without signing in (after the language segment). */
const PUBLIC_PAGES = new Set(["sign-in", "not-authorised"]);

/**
 * 1. Send every page without a language prefix to /en or /ar.
 * 2. Send visitors without a session cookie to the sign-in page. This is only a fast
 *    first check: every page and action checks the session on the server as well.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first = "", second = ""] = pathname.split("/");

  if (!hasLocale(first)) {
    const prefersArabic = (request.headers.get("accept-language") ?? "").toLowerCase().startsWith("ar");
    request.nextUrl.pathname = `/${prefersArabic ? "ar" : defaultLocale}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(request.nextUrl);
  }

  if (!PUBLIC_PAGES.has(second) && !getSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${first}/sign-in`;
    url.search = "";
    return NextResponse.redirect(url);
  }
}

export const config = {
  // Skip Next internals, API routes (including /api/auth) and static files (anything with a dot).
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
