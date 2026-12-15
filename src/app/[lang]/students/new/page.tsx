import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { StudentForm } from "@/components/students/StudentForm";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { requirePermission } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadRoutes } from "@/lib/students/load";
import { createClient } from "@/lib/supabase/server";
import { saveStudent } from "../actions";

/** New admission between uploads (Registration Office and App data administrator). */
async function NewStudentContent({ searchParams }: PageProps<"/[lang]/students/new">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requirePermission(locale, "students.manage");
  const s = t.students;
  const query = await searchParams;
  const errors = s.errors as Record<string, string>;
  const error = typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const supabase = await createClient();

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl space-y-6 p-6">
        <Link href={`/${locale}/students`} className="text-sm underline">
          {s.back}
        </Link>
        <h1 className="text-2xl font-medium">{s.newTitle}</h1>
        <p className="text-sm text-nvs-grey">{s.numberNote}</p>
        {error && (
          <p role="alert" data-testid="form-error" className="rounded-lg border border-nvs-red p-3">
            {error}
          </p>
        )}
        <LeafCard>
          {!current ? (
            s.noYear
          ) : (
            <StudentForm
              action={saveStudent}
              lang={locale}
              s={{ ...s, relations: s.relations as Record<string, string> }}
              student={null}
              classes={current.setup.classes.map((c) => c.code)}
              routes={await loadRoutes(supabase, current.yearId)}
            />
          )}
        </LeafCard>
      </main>
    </AppShell>
  );
}

export default function NewStudentPage(props: PageProps<"/[lang]/students/new">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewStudentContent {...props} />
    </Suspense>
  );
}
