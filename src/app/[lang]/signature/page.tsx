import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Flash } from "@/components/attendance/Parts";
import { button, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { SignaturePad } from "@/components/signature/SignaturePad";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { otherLocale } from "@/i18n/locales";
import { signOut } from "@/lib/auth/actions";
import { getSignInState } from "@/lib/auth/session";
import { dataUrl, loadTexts } from "@/lib/signature/load";
import { createClient } from "@/lib/supabase/server";
import { saveSignature } from "./actions";

/**
 * The person's own signature and the texts they accept. At the first sign-in, after a text changes and in
 * a new school year it is the only page open; afterwards it is "My signature" in the menu.
 */
async function SignatureContent({ searchParams }: PageProps<"/[lang]/signature">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const state = await getSignInState();
  // requireUser() would lead back here.
  if (state.kind === "none") redirect(`/${locale}/sign-in`);
  if (state.kind === "not_staff") redirect(`/api/auth/sign-out?lang=${locale}&error=staff_inactive`);
  const { user } = state;
  const supabase = await createClient();
  const [query, texts, { data: ready }, { data: mine }, { data: accepted }] = await Promise.all([
    searchParams,
    loadTexts(supabase),
    supabase.rpc("signature_state"),
    supabase.rpc("my_signature"),
    supabase.from("acknowledgements").select("code, version, accepted_at").eq("staff_id", user.id).is("ref_id", null).order("accepted_at"),
  ]);
  const s = t.signature;
  const ar = locale === "ar";
  const signature = mine?.[0];
  const due = texts.filter((x) => ready?.[0]?.due.includes(`${x.code}:${x.version}`));
  const errors = s.errors as Record<string, string>;
  const hidden = <input type="hidden" name="lang" value={locale} />;
  const current = signature && (
    <div>
      <p className="text-sm text-nvs-grey">{s.current}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- from the database, never a public file */}
      <img src={dataUrl(signature.image)} alt={s.current} data-testid="my-signature" className="mt-1 h-16 max-w-full object-contain" />
      <p className="mt-1 text-sm text-nvs-grey">{fill(s.addedOn, { date: stampDate(signature.added_at) })}</p>
      {signature.earlier > 0 && <p className="text-sm text-nvs-grey">{fill(s.earlier, { n: signature.earlier })}</p>}
    </div>
  );
  const flash = <Flash ok={query.saved ? s.saved : null} error={typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null} />;
  const bodyOf = (x: (typeof texts)[number]) => (
    <>
      <p className="whitespace-pre-line">{ar ? x.body_ar : x.body_en}</p>
      {!x.approved_on && <p className="mt-1 text-sm font-medium text-nvs-red">{s.draft}</p>}
    </>
  );

  if (user.signed) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
          <h1 className="text-2xl font-medium">{s.title}</h1>
          {flash}
          <LeafCard>{current}</LeafCard>
          <LeafCard>
            <details open={!!query.error}>
              <summary className="cursor-pointer font-medium">{s.replace}</summary>
              <p className="my-3 text-sm text-nvs-grey">{s.replaceNote}</p>
              <form action={saveSignature} className="space-y-4">
                {hidden}
                <input type="hidden" name="needs_image" value="1" />
                <SignaturePad strings={s} />
                <button type="submit" className={button}>
                  {s.replaceSave}
                </button>
              </form>
            </details>
          </LeafCard>
          <LeafCard>
            <h2 className="font-medium">{s.accepted}</h2>
            <ul className="mt-3 space-y-4" data-testid="accepted-texts">
              {texts.filter((x) => x.required).map((x) => {
                const at = accepted?.findLast((a) => a.code === x.code && a.version === x.version)?.accepted_at;
                return (
                  <li key={x.code}>
                    <details>
                      <summary className="cursor-pointer">
                        {ar ? x.title_ar : x.title_en}
                        {at && <span className="block text-sm text-nvs-grey">{fill(s.acceptedOn, { date: stampDate(at) })}</span>}
                      </summary>
                      <div className="mt-2 text-sm">{bodyOf(x)}</div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </LeafCard>
        </main>
      </AppShell>
    );
  }

  const step = (title: string, children: ReactNode) => (
    <LeafCard>
      <h2 className="mb-3 font-medium">{title}</h2>
      {children}
    </LeafCard>
  );
  return (
    <div className="min-h-screen bg-nvs-canvas">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-nvs-blue px-4 py-3 text-white">
        <Image src="/brand/logo-horizontal-negative.png" alt={t.app.school} width={2421} height={372} className="h-auto w-[170px]" priority />
        <div className="flex items-center gap-2 text-sm">
          <span data-testid="user-name">{ar && user.nameAr ? user.nameAr : user.nameEn}</span>
          <LanguageSwitch label={t.nav.switchLanguage} target={otherLocale(locale)} className="rounded-full border border-white/60 px-4 py-1 hover:bg-white/10" />
          <form action={signOut}>
            {hidden}
            <button type="submit" className="rounded-full border border-white/60 px-4 py-1 hover:bg-white/10">
              {t.nav.signOut}
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{signature ? s.title : s.setupTitle}</h1>
        <p>{signature ? s.againIntro : s.intro}</p>
        {flash}
        <form action={saveSignature} className="space-y-5" data-testid="sign-up">
          {hidden}
          {!signature && <input type="hidden" name="needs_image" value="1" />}
          {step(s.stepSign, signature ? current : <SignaturePad strings={s} />)}
          {step(
            s.stepTexts,
            <ul className="space-y-5">
              {due.map((x) => (
                <li key={x.code}>
                  <h3 className="font-medium">{ar ? x.title_ar : x.title_en}</h3>
                  <div className="mt-1 text-sm">{bodyOf(x)}</div>
                  <label className="mt-2 flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" name="text" value={`${x.code}:${x.version}`} required className="size-5 accent-nvs-blue" />
                    {s.accept}
                  </label>
                </li>
              ))}
            </ul>,
          )}
          <button type="submit" className={button}>
            {s.save}
          </button>
        </form>
      </main>
    </div>
  );
}

export default function SignaturePage(props: PageProps<"/[lang]/signature">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignatureContent {...props} />
    </Suspense>
  );
}
