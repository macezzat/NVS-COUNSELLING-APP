import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";
import { can } from "@/lib/auth/permissions";
import { getSignInState } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadRoutes, loadYearStudents } from "@/lib/students/load";
import { buildStudentWorkbook, workbookFileName } from "@/lib/students/workbook";
import { createClient } from "@/lib/supabase/server";

/**
 * Downloads 00-FRM-06 for the current year: ?kind=blank (template) or ?kind=current (the list the
 * app holds, with student numbers). Student managers only; built in memory, never stored.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const rawLang = searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const state = await getSignInState();
  if (state.kind !== "staff") return NextResponse.redirect(`${origin}/${lang}/sign-in`);
  if (!state.user.signed) return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/signature`);
  if (!can(state.user, "students.manage")) return new NextResponse("Not authorised", { status: 403 });

  const current = await currentSetup();
  if (!current) return NextResponse.redirect(`${origin}/${lang}/admin/students?error=no_year`);
  const supabase = await createClient();
  const isCurrent = searchParams.get("kind") === "current";
  const [routes, students] = await Promise.all([
    loadRoutes(supabase, current.yearId),
    isCurrent ? loadYearStudents(supabase, current.yearId, current.setup) : Promise.resolve([]),
  ]);
  const bytes = buildStudentWorkbook({
    yearName: current.setup.year.name,
    classes: current.setup.classes.map((c) => c.code),
    routes,
    students: students.map(({ buildingCode, ...s }) => (void buildingCode, s)),
  });
  const name = workbookFileName(current.setup.year.name, isCurrent);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\w .()-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
