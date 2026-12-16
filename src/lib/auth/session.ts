import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";
import { can, isRoleCode, type Action, type RoleGrant, type Subject } from "./permissions";

export interface CurrentUser extends Subject {
  /** Staff record id (public.staff). */
  id: string;
  email: string;
  nameEn: string;
  nameAr: string;
  /** Has a signature and accepted this school year's texts; otherwise only the signature page is open. */
  signed: boolean;
  roles: (RoleGrant & { nameEn: string; nameAr: string })[];
}

/** Signed in, and on the staff list? `not_staff`: signed in to Supabase but not active staff. */
export type SignInState = { kind: "none" } | { kind: "not_staff" } | { kind: "staff"; user: CurrentUser };

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export async function getSignInState(): Promise<SignInState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const authUserId = data?.claims.sub;
  if (!authUserId) return { kind: "none" };

  // The access rules show a person only their own record, and only while active.
  const { data: staff } = await supabase
    .from("staff")
    .select("id, email, name_en, name_ar, active")
    .eq("auth_user_id", authUserId)
    .eq("active", true)
    .maybeSingle();
  if (!staff) return { kind: "not_staff" };

  const today = isoDate(schoolToday());
  const [{ data: assignments }, { data: signature }] = await Promise.all([
    supabase
      .from("role_assignments")
      .select("role_code, building_code, roles(name_en, name_ar), academic_years!inner(is_current)")
      .eq("staff_id", staff.id)
      .eq("academic_years.is_current", true)
      .lte("starts_on", today)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("role_code")
      .order("building_code"),
    supabase.rpc("signature_state"),
  ]);
  const signed = !!signature?.[0]?.has_signature && signature[0].due.length === 0;

  const roles = (assignments ?? [])
    .filter((a) => isRoleCode(a.role_code))
    .map((a) => ({
      code: a.role_code as RoleGrant["code"],
      buildingCode: a.building_code,
      nameEn: a.roles?.name_en ?? a.role_code,
      nameAr: a.roles?.name_ar ?? a.role_code,
    }));

  return {
    kind: "staff",
    user: { id: staff.id, email: staff.email, nameEn: staff.name_en, nameAr: staff.name_ar, active: true, signed, roles },
  };
}

/** The signed-in staff member, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const state = await getSignInState();
  return state.kind === "staff" ? state.user : null;
}

/**
 * For pages: signed-in active staff only. Others go to sign-in (closed access is signed out). Without a
 * signature, or with a text not yet accepted, every page leads to the signature page; the database
 * refuses changes by such a person in any case.
 */
export async function requireUser(locale: string): Promise<CurrentUser> {
  const state = await getSignInState();
  if (state.kind === "staff") {
    if (!state.user.signed) redirect(`/${locale}/signature`);
    return state.user;
  }
  if (state.kind === "not_staff") redirect(`/api/auth/sign-out?lang=${locale}&error=staff_inactive`);
  redirect(`/${locale}/sign-in`);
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
