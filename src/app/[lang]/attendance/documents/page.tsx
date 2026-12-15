import { redirect } from "next/navigation";
import { Suspense } from "react";
import { stampDate } from "@/components/attendance/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { buildingsFor } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { createClient } from "@/lib/supabase/server";

/** Documents of excused absences, newest first (the access rules decide which buildings). */
async function DocumentsContent() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  if (buildingsFor(user, "absencedocs.read").length === 0) redirect(`/${locale}/not-authorised`);
  const s = t.attendance;
  const docTypes = s.docTypes as Record<string, string>;
  const ar = locale === "ar";
  const current = await currentSetup();
  const supabase = await createClient();
  const { data: docs } = current
    ? await supabase
        .from("absence_documents")
        .select("id, covers_from, covers_to, doc_type, uploaded_at, student_id, students(student_no, name_en, name_ar)")
        .eq("academic_year_id", current.yearId)
        .order("uploaded_at", { ascending: false })
        .limit(200)
    : { data: [] };
  const ids = [...new Set((docs ?? []).map((d) => d.student_id))];
  const { data: enrolments } =
    current && ids.length
      ? await supabase.from("student_enrolments").select("student_id, class_code").eq("academic_year_id", current.yearId).in("student_id", ids)
      : { data: [] };
  const classOf = new Map((enrolments ?? []).map((e) => [e.student_id, e.class_code]));

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-medium">{s.docsPageTitle}</h1>
        <p className="mt-1 text-sm text-nvs-grey">{s.docsPageIntro}</p>
        {!docs?.length ? (
          <LeafCard className="mt-5">{current ? s.docsNone : s.noYear}</LeafCard>
        ) : (
          <ul className="mt-5 space-y-2" data-testid="documents">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-leaf border border-nvs-line bg-white p-4">
                <div>
                  <p className="font-medium">
                    {ar ? d.students?.name_ar : d.students?.name_en} · <bdi>{classOf.get(d.student_id)}</bdi>
                  </p>
                  <p className="text-sm text-nvs-grey">
                    {docTypes[d.doc_type]} · {s.docDates}: <bdi>{d.covers_from === d.covers_to ? d.covers_from : `${d.covers_from} / ${d.covers_to}`}</bdi> ·{" "}
                    {s.docUploadedAt}: <bdi>{stampDate(d.uploaded_at)}</bdi>
                  </p>
                </div>
                <a href={`/api/absence-documents/${d.id}?lang=${locale}`} target="_blank" rel="noreferrer" className="rounded-full border border-nvs-blue px-4 py-2 text-sm">
                  {s.docOpen}
                </a>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <DocumentsContent />
    </Suspense>
  );
}
