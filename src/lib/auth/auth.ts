import "server-only";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { checkStaff, devLoginEnabled, normaliseEmail } from "./staff-gate";

const SESSION_HOURS = 12; // sign in once per school day

export const devLogin = devLoginEnabled(process.env);

const microsoftConfigured = Boolean(
  process.env.MICROSOFT_TENANT_ID && process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET,
);
export const microsoftEnabled = microsoftConfigured;

async function findStaffByEmail(email: string | undefined | null) {
  if (!email) return null;
  return db.user.findUnique({ where: { email: normaliseEmail(email) }, select: { id: true, active: true } });
}

/** Microsoft tokens are not needed after sign-in, so they are never stored. */
const withoutTokens = <T extends Record<string, unknown>>(account: T) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

const options = {
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  telemetry: { enabled: false },
  session: {
    expiresIn: SESSION_HOURS * 60 * 60,
    updateAge: SESSION_HOURS * 60 * 60, // no extension: a fresh sign-in each day
  },
  user: {
    additionalFields: {
      nameAr: { type: "string", required: false, input: false, defaultValue: "" },
      active: { type: "boolean", required: false, input: false, defaultValue: true },
    },
    // Only staff already on the app's staff list may sign in with Microsoft.
    validateUserInfo: async ({ user, source }) => {
      if (source.method !== "oauth") return;
      if (source.action === "create-user") {
        await audit({ action: "sign_in_refused", entity: "User", reason: "not_on_staff_list" });
        return { error: "not_on_staff_list" };
      }
      const result = checkStaff(await findStaffByEmail(user.email));
      if (!result.ok) {
        await audit({ action: "sign_in_refused", entity: "User", reason: result.error });
        return { error: result.error };
      }
    },
  },
  account: {
    accountLinking: { enabled: true, trustedProviders: ["microsoft"] },
  },
  emailAndPassword: {
    // Development sign-in only (invented test users); off in production.
    enabled: devLogin,
    disableSignUp: true,
  },
  socialProviders: microsoftConfigured
    ? {
        microsoft: {
          clientId: process.env.MICROSOFT_CLIENT_ID as string,
          clientSecret: process.env.MICROSOFT_CLIENT_SECRET as string,
          tenantId: process.env.MICROSOFT_TENANT_ID as string, // school tenant only
          disableSignUp: true,
          disableProfilePhoto: true,
          disableDefaultScope: true,
          scope: ["openid", "profile", "email", "User.Read"],
          prompt: "select_account",
        },
      }
    : {},
  onAPIError: { errorURL: "/sign-in" },
  databaseHooks: {
    session: {
      create: {
        // Every sign-in method: inactive staff never get a session.
        before: async (session) => {
          const staff = await db.user.findUnique({ where: { id: session.userId }, select: { active: true } });
          const result = checkStaff(staff);
          if (!result.ok) {
            await audit({ action: "sign_in_refused", entity: "User", entityId: session.userId, reason: result.error });
            return false;
          }
        },
        after: async (session) => {
          await audit({ action: "sign_in", entity: "Session", entityId: session.id, userId: session.userId });
        },
      },
    },
    account: {
      create: { before: async (account) => withoutTokens(account) },
      update: { before: async (account) => withoutTokens(account) },
    },
  },
  plugins: [nextCookies()],
} satisfies BetterAuthOptions;

export const auth = betterAuth(options);
