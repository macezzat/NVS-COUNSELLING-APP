import { createClient } from "@supabase/supabase-js";
import { TEST_STAFF } from "../src/lib/auth/test-staff";
import { ensureSignedUp } from "../src/lib/signature/test-signatures";
import type { Database } from "../src/lib/supabase/types";

/** Development project only: every invented staff member who has no signature yet signs up once (no page opens without it). */
export default async function globalSetup() {
  const signedIn = async (email: string) => {
    const c = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await c.auth.signInWithPassword({ email, password: process.env.DEV_LOGIN_PASSWORD! });
    if (error) throw new Error(`${email}: ${error.message}`);
    await ensureSignedUp(c, email);
    return c;
  };
  const head = await signedIn("head.office@nvs-dev.test");
  const { data, error } = await head.rpc("signature_overview");
  if (error) throw new Error(error.message);
  const waiting = new Set(data.filter((p) => !p.added_at || p.due.length).map((p) => p.name_en));
  for (const p of TEST_STAFF) if (waiting.has(p.name)) await signedIn(p.email);
}
