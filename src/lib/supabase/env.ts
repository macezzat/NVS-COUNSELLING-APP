/**
 * Supabase project address and PUBLIC (publishable) key. Both are safe in the browser: every
 * table is protected by the database's access rules (supabase/migrations). No database
 * password, service key or certificate is used by the app.
 */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).");
  }
  return { url, key };
}
