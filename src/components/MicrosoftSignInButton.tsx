"use client";

import { authClient } from "@/lib/auth/client";

export function MicrosoftSignInButton({ label, lang }: { label: string; lang: string }) {
  return (
    <button
      type="button"
      className="w-full rounded-full bg-nvs-blue px-5 py-3 text-white"
      onClick={() =>
        authClient.signIn.social({
          provider: "microsoft",
          callbackURL: `/${lang}`,
          errorCallbackURL: `/${lang}/sign-in`,
        })
      }
    >
      {label}
    </button>
  );
}
