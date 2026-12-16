import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";
import { getSignInState } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Opens an excused-absence document. The database checks the role and writes the opening to the
 * audit log first; only then is a link made, valid for one minute.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/absence-documents/[id]">) {
  const rawLang = request.nextUrl.searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const state = await getSignInState();
  if (state.kind !== "staff") return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/sign-in`);
  if (!state.user.signed) return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/signature`);
  const { id } = await params;
  const supabase = await createClient();
  const { data: path, error } = await supabase.rpc("log_document_view", { p_document: id });
  if (error || !path) return new NextResponse("Not available", { status: error?.message === "not_authorised" ? 403 : 404 });
  const { data } = await supabase.storage.from("absence-documents").createSignedUrl(path, 60);
  if (!data) return new NextResponse("Not available", { status: 404 });
  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
