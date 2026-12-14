"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";

/** Supabase in the browser (sign-in redirect only; data is read on the server). */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
