/** Rules for who may sign in. Pure functions; the database lookup is passed in. */

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export type GateResult = { ok: true } | { ok: false; error: "not_on_staff_list" | "staff_inactive" };

/** A sign-in is allowed only for an active staff member on the app's staff list. */
export function checkStaff(staff: { active: boolean } | null | undefined): GateResult {
  if (!staff) return { ok: false, error: "not_on_staff_list" };
  if (!staff.active) return { ok: false, error: "staff_inactive" };
  return { ok: true };
}

/**
 * Development sign-in (invented test users, password from .env) is allowed only when
 * DEV_LOGIN=true and never in production. In production with DEV_LOGIN set, the app
 * refuses to start.
 */
export function devLoginEnabled(env: { NODE_ENV?: string; DEV_LOGIN?: string }): boolean {
  const requested = env.DEV_LOGIN === "true";
  if (requested && env.NODE_ENV === "production") {
    throw new Error("DEV_LOGIN must not be set in production. Remove it from the environment.");
  }
  return requested;
}
