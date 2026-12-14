"use client";

import { createClient } from "@/lib/supabase/client";

/** Microsoft (school account) sign-in through Supabase; the school tenant is set in Supabase. */
export function MicrosoftSignInButton({ label, lang }: { label: string; lang: string }) {
  return (
    <button
      type="button"
      className="w-full rounded-full bg-nvs-blue px-5 py-3 text-white"
      onClick={() =>
        createClient().auth.signInWithOAuth({
          provider: "azure",
          options: {
            scopes: "openid email profile",
            redirectTo: `${window.location.origin}/api/auth/callback?lang=${lang}`,
          },
        })
      }
    >
      {label}
    </button>
  );
}
