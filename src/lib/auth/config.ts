import { devLoginEnabled } from "./staff-gate";

/** Development sign-in with invented test staff (development Supabase project only). */
export const devLogin = devLoginEnabled(process.env);

/**
 * Microsoft sign-in button: shown once IT has registered the app and the Microsoft (Azure)
 * provider is switched on in the Supabase project (docs/IT/Microsoft sign-in registration.md).
 */
export const microsoftEnabled = process.env.NEXT_PUBLIC_MICROSOFT_SIGN_IN === "true";
