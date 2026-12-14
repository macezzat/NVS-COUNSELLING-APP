import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";
import type { Database } from "./types";

/**
 * Supabase for Server Components, Server Actions and Route Handlers, acting as the signed-in
 * person (their session cookie), so the database's access rules apply. One per request.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase checks session expiry against the clock: request-time work, never in the static shell.
  await io();
  const { url, key } = supabaseEnv();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
