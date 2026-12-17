import { NextResponse, type NextRequest } from "next/server";
import { entryTitle, meetingTitle } from "@/components/meetings/text";
import ar from "@/i18n/dictionaries/ar.json";
import en from "@/i18n/dictionaries/en.json";
import { hasLocale } from "@/i18n/locales";
import { getSignInState } from "@/lib/auth/session";
import { isoToday } from "@/lib/control/load";
import { calendarFile, entryId, type IcsEvent } from "@/lib/meetings/ics";
import { loadMeeting, loadMyCalendar } from "@/lib/meetings/load";
import { nextDate } from "@/lib/meetings/rules";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * One's own calendar as a file: one confirmed meeting (`meeting`), or the next four weeks with lessons, duty
 * days, confirmed meetings and times kept free. The many short building tasks are left out.
 */
export async function GET(request: NextRequest) {
  const rawLang = request.nextUrl.searchParams.get("lang") ?? "en";
  const lang = hasLocale(rawLang) ? rawLang : "en";
  const state = await getSignInState();
  if (state.kind !== "staff") return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/sign-in`);
  if (!state.user.signed) return NextResponse.redirect(`${request.nextUrl.origin}/${lang}/signature`);
  const m = (lang === "ar" ? ar : en).meetings;
  const supabase = await createClient();
  const id = request.nextUrl.searchParams.get("meeting");
  const events: IcsEvent[] = [];
  if (id !== null) {
    const row = UUID.test(id) ? await loadMeeting(supabase, id) : undefined;
    if (!row || row.status !== "confirmed") return new NextResponse("Not available", { status: 404 });
    events.push({ uid: row.id, start: Date.parse(row.starts_at), end: Date.parse(row.ends_at), title: meetingTitle(m, row), place: row.place, text: row.notes, sequence: row.round });
  } else {
    const from = isoToday();
    for (const r of await loadMyCalendar(supabase, from, nextDate(from, 27))) {
      if (r.kind === "duty" || r.kind === "absence" || (r.kind === "meeting" && r.state !== "confirmed")) continue;
      events.push({
        uid: r.ref ?? entryId(state.user.id, r.kind, r.starts_at, r.title_en),
        start: Date.parse(r.starts_at),
        end: Date.parse(r.ends_at),
        allDay: r.kind === "duty_day",
        title: entryTitle(m, r, lang === "ar"),
        place: r.place,
        sequence: r.round ?? 0,
      });
    }
  }
  return new NextResponse(calendarFile(events, Date.now(), m.calendarTitle), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${id ? "meeting" : "calendar"}.ics"`, "Cache-Control": "no-store" },
  });
}
