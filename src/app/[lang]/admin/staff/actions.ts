"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { hasLocale } from "@/i18n/locales";
import { audit } from "@/lib/audit";
import { isRoleCode } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { normaliseEmail } from "@/lib/auth/staff-gate";
import { db } from "@/lib/db";
import { addDays, schoolToday } from "@/lib/time/school-date";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUILDING = /^B\d{1,2}$/;

function read(form: FormData) {
  const raw = String(form.get("lang") ?? "en");
  const lang = hasLocale(raw) ? raw : "en";
  const field = (name: string) => String(form.get(name) ?? "").trim();
  return { lang, field, page: `/${lang}/admin/staff` };
}

export async function addStaff(form: FormData) {
  const { lang, field, page } = read(form);
  const actor = await requirePermission(lang, "staff.manage");
  const email = normaliseEmail(field("email"));
  const name = field("nameEn");
  if (!EMAIL.test(email) || !name) redirect(`${page}?error=invalid`);
  if (await db.user.findUnique({ where: { email } })) redirect(`${page}?error=exists`);

  // Email is the school account the IT department gave this person, so it counts as verified.
  const user = await db.user.create({
    data: { id: randomUUID(), email, name, nameAr: field("nameAr"), emailVerified: true, active: true },
  });
  await audit({ action: "create", entity: "User", entityId: user.id, userId: actor.id, after: { email, name } });
  redirect(`${page}?saved=1`);
}

export async function setActive(form: FormData) {
  const { lang, field, page } = read(form);
  const actor = await requirePermission(lang, "staff.manage");
  const userId = field("userId");
  const active = field("active") === "true";
  if (!active && userId === actor.id) redirect(`${page}?error=self`);

  const before = await db.user.findUnique({ where: { id: userId }, select: { active: true } });
  if (!before) redirect(`${page}?error=invalid`);
  await db.user.update({ where: { id: userId }, data: { active } });
  // Closing access ends every open session at once.
  if (!active) await db.session.deleteMany({ where: { userId } });
  await audit({ action: "update", entity: "User", entityId: userId, userId: actor.id, before, after: { active } });
  redirect(`${page}?saved=1`);
}

export async function assignRole(form: FormData) {
  const { lang, field, page } = read(form);
  const actor = await requirePermission(lang, "staff.manage");
  const userId = field("userId");
  const roleCode = field("roleCode");
  const buildingCode = field("buildingCode").toUpperCase() || null;
  if (!isRoleCode(roleCode) || (buildingCode !== null && !BUILDING.test(buildingCode))) {
    redirect(`${page}?error=invalid`);
  }
  const year = await db.academicYear.findFirst({ where: { isCurrent: true } });
  if (!year) redirect(`${page}?error=invalid`);

  const assignment = await db.roleAssignment.create({
    data: { userId, roleCode, buildingCode, academicYearId: year.id, startsOn: schoolToday() },
  });
  await audit({
    action: "create",
    entity: "RoleAssignment",
    entityId: assignment.id,
    userId: actor.id,
    after: { userId, roleCode, buildingCode },
  });
  redirect(`${page}?saved=1`);
}

export async function endRole(form: FormData) {
  const { lang, field, page } = read(form);
  const actor = await requirePermission(lang, "staff.manage");
  const id = field("assignmentId");
  // Ends at the close of yesterday, so the role no longer applies from today.
  const endsOn = addDays(schoolToday(), -1);
  const assignment = await db.roleAssignment.update({ where: { id }, data: { endsOn } });
  await audit({
    action: "update",
    entity: "RoleAssignment",
    entityId: id,
    userId: actor.id,
    after: { endsOn: endsOn.toISOString().slice(0, 10), roleCode: assignment.roleCode },
  });
  redirect(`${page}?saved=1`);
}
