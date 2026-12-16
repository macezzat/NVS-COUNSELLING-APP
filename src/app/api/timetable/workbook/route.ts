import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";
import { can } from "@/lib/auth/permissions";
import { getSignInState } from "@/lib/auth/session";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadTimetable, teacherDirectory, timetableContext } from "@/lib/lessons/load";
import { createClient } from "@/lib/supabase/server";
import { buildTimetableWorkbook, FORM } from "@/lib/timetable/workbook";

/** Downloads 00-FRM-07 for the current year: ?kind=blank, or ?kind=current with the timetable in use. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const rawLang = searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const state = await getSignInState();
  if (state.kind !== "staff") return NextResponse.redirect(`${origin}/${lang}/sign-in`);
  if (!state.user.signed) return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/signature`);
  if (!can(state.user, "timetable.manage")) return new NextResponse("Not authorised", { status: 403 });
  const current = await currentSetup();
  if (!current) return NextResponse.redirect(`${origin}/${lang}/admin/timetable?error=no_year`);
  const supabase = await createClient();
  const directory = await teacherDirectory(supabase);
  const isCurrent = searchParams.get("kind") === "current";
  const bytes = buildTimetableWorkbook({
    yearName: current.setup.year.name,
    context: timetableContext(current.setup, directory),
    lessons: isCurrent ? await loadTimetable(supabase, current.yearId, directory, isoToday()) : [],
  });
  const name = `${FORM.code} ${FORM.titleEn} ${current.setup.year.name}${isCurrent ? "" : " blank"} ${FORM.version}.xlsx`;
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
