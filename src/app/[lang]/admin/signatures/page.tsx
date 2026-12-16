import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonLight, input, stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Who has signed up, looking up a check code, and the state of the nightly seals. Never shows a signature. */
async function SignaturesContent({ searchParams }: PageProps<"/[lang]/admin/signatures">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  if (!can(user, "staff.manage") && !can(user, "warnings.hr")) redirect(`/${locale}/not-authorised`);
  const checks = can(user, "audit.read") || can(user, "warnings.hr");
  const query = await searchParams;
  const code = typeof query.code === "string" ? query.code.trim().slice(0, 40) : "";
  const supabase = await createClient();
  const [{ data: people }, { data: found }, { data: seals }] = await Promise.all([
    supabase.rpc("signature_overview"),
    checks && code ? supabase.rpc("check_code", { p_code: code }) : { data: null },
    checks ? supabase.rpc("check_seals", { p_last: query.seals === "all" ? null : 7 }) : { data: null },
  ]);
  const s = t.signature;
  const ar = locale === "ar";
  const rows = people ?? [];
  const stateOf = (p: (typeof rows)[number]) => (!p.added_at ? "none" : p.due.length ? "texts" : "ready");
  const seal = seals?.[0];
  const hit = found?.[0];

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="text-2xl font-medium">{s.overviewTitle}</h1>
          <p className="mt-1 text-nvs-grey">{s.overviewIntro}</p>
        </div>
        <LeafCard>
          <p className="font-medium" data-testid="ready-count">
            {fill(s.count, { n: rows.filter((p) => stateOf(p) === "ready").length, of: rows.length })}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-nvs-line text-start">
                  {[s.person, s.posts, s.state].map((h) => (
                    <th key={h} className="py-2 pe-4 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.staff_id} className="border-b border-nvs-line align-top" data-testid="signer">
                    <td className="py-2 pe-4">{ar && p.name_ar ? p.name_ar : p.name_en}</td>
                    <td className="py-2 pe-4 text-nvs-grey">{ar ? p.posts_ar : p.posts_en}</td>
                    <td className={`py-2 ${stateOf(p) === "ready" ? "" : "font-medium text-nvs-red"}`}>
                      {s.states[stateOf(p)]}
                      {p.added_at && <span className="block font-normal text-nvs-grey">{fill(s.addedOn, { date: stampDate(p.added_at) })}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </LeafCard>

        {checks && (
          <LeafCard>
            <h2 className="font-medium">{s.checkTitle}</h2>
            <p className="mt-1 text-sm text-nvs-grey">{s.checkIntro}</p>
            <form className="mt-3 flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                {s.checkLabel}
                <input name="code" defaultValue={code} required maxLength={40} dir="ltr" className={input} />
              </label>
              <button type="submit" className={buttonLight}>
                {s.check}
              </button>
            </form>
            {code && (
              <div className="mt-3 text-sm" data-testid="code-result">
                {hit ? (
                  <>
                    <p>
                      {s.entities[hit.entity as keyof typeof s.entities] ?? s.entities.other}: {ar && hit.name_ar ? hit.name_ar : hit.name_en},{" "}
                      {fill(s.signedOn, { date: stampDate(hit.signed_at), time: stamp(hit.signed_at) })}
                    </p>
                    <p className={`font-medium ${hit.unchanged ? "" : "text-nvs-red"}`}>{hit.unchanged ? s.checkOk : s.checkBad}</p>
                  </>
                ) : (
                  <p>{s.checkNone}</p>
                )}
              </div>
            )}
          </LeafCard>
        )}

        {checks && (
          <LeafCard accent={!!seal?.broken_at}>
            <h2 className="font-medium">{s.sealTitle}</h2>
            <p className="mt-1 text-sm text-nvs-grey">{s.sealText}</p>
            <div className="mt-3 space-y-1 text-sm" data-testid="seals">
              {!seal?.checked || !seal.sealed_at ? (
                <p>{s.sealNone}</p>
              ) : (
                <>
                  <p className={seal.broken_at ? "font-medium text-nvs-red" : ""}>
                    {seal.broken_at ? fill(s.sealBad, { date: stampDate(seal.broken_at) }) : fill(s.sealOk, { n: seal.checked, entries: seal.entries })}
                  </p>
                  <p>{fill(s.sealLast, { date: stampDate(seal.sealed_at), code: `⁦${seal.code}⁩` })}</p>
                  <Link href={`/${locale}/admin/signatures?seals=all`} className="underline">
                    {s.sealAll}
                  </Link>
                </>
              )}
            </div>
          </LeafCard>
        )}
      </main>
    </AppShell>
  );
}

export default function SignaturesPage(props: PageProps<"/[lang]/admin/signatures">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignaturesContent {...props} />
    </Suspense>
  );
}
