import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { otherLocale } from "@/i18n/locales";
import { signOut } from "@/lib/auth/actions";
import { buildingsFor, can } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { attendanceAccess, onGateDuty } from "@/lib/attendance/load";
import { myAlerts } from "@/lib/control/load";
import { dutyAccess, openNotices } from "@/lib/lessons/follow-up-load";
import { LanguageSwitch } from "../LanguageSwitch";
import { MobileMenu } from "./MobileMenu";
import { NavLinks, type NavItem } from "./NavLinks";

/**
 * Layout for signed-in pages (design option C, chosen by the Principal 14 Dec 2026):
 * navy side menu (on the right in Arabic, automatically, as it follows the page direction),
 * folding into a top bar with a menu button on phones. Pages put their content in `children`.
 */
export async function AppShell({ user, children }: { user: CurrentUser; children: ReactNode }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const name = locale === "ar" && user.nameAr ? user.nameAr : user.nameEn;
  const buildings = [...new Set(user.roles.map((r) => r.buildingCode).filter(Boolean))].join(", ");

  const [alerts, notices] = await Promise.all([myAlerts(user), openNotices(user)]);
  const open = alerts.filter((a) => !a.acknowledgedAt).length + notices.length;
  const duty = dutyAccess(user);
  const items: NavItem[] = [{ href: `/${locale}`, label: t.nav.home }];
  if (user.roles.some((r) => r.buildingCode !== null) || can(user, "control.overview")) items.push({ href: `/${locale}/today`, label: t.nav.today });
  items.push({ href: `/${locale}/alerts`, label: t.nav.alerts, count: open }, { href: `/${locale}/calendar`, label: t.nav.calendar });
  const attendance = attendanceAccess(user);
  if (attendance.any) items.push({ href: `/${locale}/attendance`, label: t.nav.attendance });
  if (can(user, "lessons.take")) items.push({ href: `/${locale}/lessons`, label: t.nav.lessons });
  if (buildingsFor(user, "lessons.read").length > 0) items.push({ href: `/${locale}/lessons/building`, label: t.nav.lessonAttendance });
  if (duty.subjects) items.push({ href: `/${locale}/lessons/subjects`, label: t.nav.subjectAttendance });
  if (duty.missed) items.push({ href: `/${locale}/lessons/missed`, label: t.nav.missedLessons });
  if (duty.marks) items.push({ href: `/${locale}/lessons/marks`, label: t.nav.latenessMarks });
  if (duty.warnings) items.push({ href: `/${locale}/warnings`, label: t.nav.warnings });
  if (can(user, "warnings.hr")) items.push({ href: `/${locale}/hr`, label: t.nav.hrRecords });
  if (buildingsFor(user, "attendance.take").length > 0 || (await onGateDuty(user))) items.push({ href: `/${locale}/late`, label: t.nav.late });
  if (buildingsFor(user, "contacts.read").length > 0) {
    items.push({ href: `/${locale}/calls`, label: t.nav.calls }, { href: `/${locale}/contacts`, label: t.nav.contacts }, { href: `/${locale}/followup`, label: t.nav.followup });
  }
  if (attendance.schoolWide) items.push({ href: `/${locale}/attendance/check`, label: t.nav.attendanceCheck });
  if (can(user, "bus.confirm")) items.push({ href: `/${locale}/attendance/bus`, label: t.nav.busRosters });
  if (buildingsFor(user, "absencedocs.read").length > 0) items.push({ href: `/${locale}/attendance/documents`, label: t.nav.absenceDocs });
  if (can(user, "control.overview")) items.push({ href: `/${locale}/control`, label: t.nav.control });
  if (can(user, "cover.manage")) items.push({ href: `/${locale}/admin/cover`, label: t.nav.cover }, { href: `/${locale}/admin/teacher-absences`, label: t.nav.teacherAbsences });
  if (can(user, "students.read") || buildingsFor(user, "students.read").length > 0) items.push({ href: `/${locale}/students`, label: t.nav.students });
  items.push({ href: `/${locale}/year`, label: t.nav.year });
  if (can(user, "staff.manage")) items.push({ href: `/${locale}/admin/staff`, label: t.nav.staff });
  if (can(user, "setup.import")) items.push({ href: `/${locale}/admin/year-setup`, label: t.nav.yearSetup });
  if (can(user, "students.manage")) items.push({ href: `/${locale}/admin/students`, label: t.nav.studentImport });
  if (can(user, "timetable.manage")) items.push({ href: `/${locale}/admin/timetable`, label: t.nav.timetable });
  if (can(user, "staff.manage") || can(user, "warnings.hr")) items.push({ href: `/${locale}/admin/signatures`, label: t.nav.signatures });
  items.push({ href: `/${locale}/hr/${user.id}`, label: t.nav.myRecord }, { href: `/${locale}/signature`, label: t.nav.mySignature });
  items.push({ href: `/${locale}/print-preview`, label: t.nav.printPreview });

  const switchClass = "rounded-full border border-white/60 px-4 py-1 text-sm text-white hover:bg-white/10";
  const signOutForm = (
    <form action={signOut}>
      <input type="hidden" name="lang" value={locale} />
      <button type="submit" className="w-full rounded-full bg-nvs-red px-4 py-2 text-sm font-medium text-white hover:brightness-110">
        {t.nav.signOut}
      </button>
    </form>
  );

  return (
    <div className="min-h-screen bg-nvs-canvas md:flex">
      {/* Desktop and tablet: side menu */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-nvs-blue px-4 py-6 text-white md:flex">
        <Link href={`/${locale}`} className="mb-8 block px-2">
          <Image src="/brand/logo-horizontal-negative.png" alt={t.app.school} width={2421} height={372} className="h-auto w-[200px]" priority />
        </Link>
        <nav aria-label={t.nav.menu} className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin]">
          <NavLinks items={items} />
        </nav>
        <div className="space-y-3 border-t border-white/15 pt-4">
          <div className="px-2">
            <p className="text-sm font-medium" data-testid="user-name">
              {name}
            </p>
            {buildings && <p className="text-xs text-white/70">{buildings}</p>}
          </div>
          <div className="px-2">
            <LanguageSwitch label={t.nav.switchLanguage} target={otherLocale(locale)} className={switchClass} />
          </div>
          {signOutForm}
        </div>
      </aside>

      {/* Phones: navy top bar, menu folds into a button */}
      <header className="no-print relative flex items-center justify-between gap-3 bg-nvs-blue px-4 py-3 text-white md:hidden">
        <Link href={`/${locale}`} className="flex items-center gap-2">
          <Image src="/brand/logo-mark-negative.png" alt={t.app.school} width={32} height={32} priority />
          <span className="text-sm font-medium" data-testid="user-name">
            {name}
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitch label={t.nav.switchLanguage} target={otherLocale(locale)} className={switchClass} />
          <MobileMenu label={t.nav.menu} closeLabel={t.nav.closeMenu}>
            <nav aria-label={t.nav.menu} className="pt-2">
              <NavLinks items={items} />
            </nav>
            <div className="mt-3 border-t border-white/15 pt-3">{signOutForm}</div>
          </MobileMenu>
        </div>
      </header>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Card with the NVS leaf corner (taken from the two figures in the logo mark). */
export function LeafCard({ children, className = "", accent = false }: { children: ReactNode; className?: string; accent?: boolean }) {
  return (
    <div
      className={`rounded-leaf border bg-white p-5 ${accent ? "border-nvs-red" : "border-nvs-line"} ${className}`}
    >
      {children}
    </div>
  );
}
