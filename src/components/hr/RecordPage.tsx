import Link from "next/link";
import { NoAccess } from "@/components/duty/NoAccess";
import { personName } from "@/components/duty/text";
import { AppShell } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadRecord, mayOpenRecord, openRecord, recordPerson } from "@/lib/hr/load";
import { hrLimits } from "@/lib/hr/rules";
import { createClient } from "@/lib/supabase/server";
import { schoolToday } from "@/lib/time/school-date";
import { StaffRecord } from "./StaffRecord";
import { introText } from "./text";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** A staff record or its archive. The opening is logged before anything is read. */
export async function RecordPage({ params, archive }: { params: Promise<{ staff: string }>; archive: boolean }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const h = t.hr;
  const { staff } = await params;
  const current = await currentSetup();
  if (!current || !UUID.test(staff) || !mayOpenRecord(user, staff, archive)) return <NoAccess user={user} text={h.notFound} />;
  const supabase = await createClient();
  const person = await recordPerson(supabase, user, staff);
  if (!person) return <NoAccess user={user} text={h.notFound} />;
  await openRecord(supabase, staff, archive);
  const escMonths = hrLimits(current.setup.targets).escMonths;
  const data = await loadRecord(supabase, staff, archive, { today: schoolToday().toISOString().slice(0, 10), yearId: current.yearId, escMonths });
  const hr = can(user, "warnings.hr");
  const base = `/${locale}/hr/${staff}`;

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <div className="flex flex-wrap justify-between gap-3 text-sm">
          {hr && (
            <Link href={archive ? base : `/${locale}/hr`} className="underline">
              {archive ? h.backRecord : h.backList}
            </Link>
          )}
          <span className="flex gap-4">
            {hr && !archive && (
              <Link href={`${base}/archive`} className="underline" data-testid="open-archive">
                {h.openArchive}
              </Link>
            )}
            <Link href={`${base}/print${archive ? "?archive=1" : ""}`} className="underline">
              {h.print}
            </Link>
          </span>
        </div>
        <p className="mt-4 text-xs font-medium uppercase tracking-[0.2em] text-nvs-red">{archive ? h.archiveTitle : h.recordTitle}</p>
        <h1 className="text-2xl font-medium" data-testid="record-person">
          {personName(locale === "ar", person.nameEn, person.nameAr)}
        </h1>
        {person.postsEn && <p className="text-sm text-nvs-grey">{locale === "ar" && person.postsAr ? person.postsAr : person.postsEn}</p>}
        <p className="mt-2 text-sm">{introText(h, archive, user.id === staff, escMonths)}</p>
        <p className="mt-1 text-xs text-nvs-grey">{h.logged}</p>
        <StaffRecord data={data} archive={archive} />
      </main>
    </AppShell>
  );
}
