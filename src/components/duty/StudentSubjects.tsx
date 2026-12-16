import { LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { loadSubjectAttendance } from "@/lib/lessons/follow-up-load";
import type { Target } from "@/lib/setup/types";
import { createClient } from "@/lib/supabase/server";
import { SubjectTable } from "./SubjectTable";

/** Absence and lateness per subject on the student's page. */
export async function StudentSubjects({ building, studentNo, targets }: { building: string; studentNo: string; targets: Target[] }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const rows = await loadSubjectAttendance(await createClient(), building, { studentNo });
  return (
    <LeafCard>
      <h2 className="font-medium">{t.duty.subjectsTitle}</h2>
      {rows.length ? (
        <SubjectTable rows={rows} targets={targets} d={t.duty} s={t.lessons} locale={locale} students={false} />
      ) : (
        <p className="mt-2 text-sm" data-testid="none-subjects">
          {t.duty.subjectsNone}
        </p>
      )}
    </LeafCard>
  );
}
