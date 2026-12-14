import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { schoolToday } from "@/lib/time/school-date";
import { auth } from "./auth";
import { can, isRoleCode, type Action, type RoleGrant, type Subject } from "./permissions";

export interface CurrentUser extends Subject {
  id: string;
  email: string;
  nameEn: string;
  nameAr: string;
  roles: (RoleGrant & { nameEn: string; nameAr: string })[];
}

/** Roles held today (Bahrain date) in the current academic year. */
async function loadRoles(userId: string, today = schoolToday()) {
  const assignments = await db.roleAssignment.findMany({
    where: {
      userId,
      academicYear: { isCurrent: true },
      startsOn: { lte: today },
      OR: [{ endsOn: null }, { endsOn: { gte: today } }],
    },
    include: { role: true },
    orderBy: [{ roleCode: "asc" }, { buildingCode: "asc" }],
  });
  return assignments
    .filter((a) => isRoleCode(a.roleCode))
    .map((a) => ({
      code: a.roleCode as RoleGrant["code"],
      buildingCode: a.buildingCode,
      nameEn: a.role.nameEn,
      nameAr: a.role.nameAr,
    }));
}

/** The signed-in staff member, or null. Reads the session from the database every time. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user || !user.active) return null;
  return {
    id: user.id,
    email: user.email,
    nameEn: user.name,
    nameAr: user.nameAr,
    active: user.active,
    roles: await loadRoles(user.id),
  };
}

/** For pages: signed-in staff only, otherwise to the sign-in page. */
export async function requireUser(locale: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/sign-in`);
  return user;
}

/** For pages and actions: the user must be allowed the action, otherwise "not authorised". */
export async function requirePermission(
  locale: string,
  action: Action,
  target: { buildingCode?: string } = {},
): Promise<CurrentUser> {
  const user = await requireUser(locale);
  if (!can(user, action, target)) redirect(`/${locale}/not-authorised`);
  return user;
}
