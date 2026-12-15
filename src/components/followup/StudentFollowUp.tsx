import { LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import type { YearSetup } from "@/lib/setup/types";
import { loadCaseList, loadContacts } from "@/lib/followup/load";
import { followUpCounts, limitsFrom, type Mark } from "@/lib/followup/rules";
import { isoToday } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";
import { CaseLine } from "./CaseLine";
import { ContactItem, type FollowupStrings } from "./ContactItem";

/** This year's counts that lead to the follow-up limits. */
export function Counts({ marks, setup, f }: { marks: Mark[]; setup: YearSetup; f: FollowupStrings }) {
  const n = followUpCounts(marks, limitsFrom(setup.targets), setup.year.t2Start);
  const rows = ["unexcused", "absent", "lateDays", "excused", "late"] as const;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5" data-testid="counts">
      {rows.map((k) => (
        <div key={k} data-testid={`count-${k}`}>
          <dt className="text-nvs-grey">{f.counts[k]}</dt>
          <dd className="text-lg font-medium">{n[k]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Counts, cases and contacts on the student's page, for those allowed. */
export async function StudentFollowUp({ yearId, setup, studentNo, marks, writes }: { yearId: string; setup: YearSetup; studentNo: string; marks: Mark[]; writes: boolean }) {
  const [t, locale, supabase] = await Promise.all([getDictionary(), getLocale(), createClient()]);
  const f = t.followup;
  const [cases, contacts] = await Promise.all([loadCaseList(supabase, yearId, { studentNo }), loadContacts(supabase, yearId, { studentNo })]);
  return (
    <>
      <LeafCard>
        <h2 className="font-medium">{f.countsTitle}</h2>
        <Counts marks={marks} setup={setup} f={f} />
      </LeafCard>
      {cases.length > 0 && (
        <section>
          <h2 className="font-medium">{f.viewCases}</h2>
          <ul className="mt-3 space-y-2">{cases.map((c) => <CaseLine key={c.id} c={c} f={f} locale={locale} showStudent={false} />)}</ul>
        </section>
      )}
      <section>
        <h2 className="font-medium">{f.contactHistory}</h2>
        {contacts.length === 0 ? (
          <p className="mt-2 text-sm">{f.contactsNone}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {contacts.map((c) => <ContactItem key={c.id} c={c} f={f} locale={locale} today={isoToday()} writes={writes} back={`students/${studentNo}`} showStudent={false} />)}
          </ul>
        )}
      </section>
    </>
  );
}
