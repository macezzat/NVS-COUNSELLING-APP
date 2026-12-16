import Link from "next/link";
import { Suspense } from "react";
import { StudentHistory } from "@/components/attendance/StudentHistory";
import { StudentSubjects } from "@/components/duty/StudentSubjects";
import { StudentFollowUp } from "@/components/followup/StudentFollowUp";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { StudentForm } from "@/components/students/StudentForm";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess } from "@/lib/attendance/load";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentSetup } from "@/lib/control/load";
import { loadMarksOf } from "@/lib/followup/load";
import { loadRoutes, loadYearStudents } from "@/lib/students/load";
import { STUDENT_NO } from "@/lib/students/parse";
import { formatPhone } from "@/lib/students/phone";
import { createClient } from "@/lib/supabase/server";
import { saveStudent } from "../actions";

async function StudentContent({ params, searchParams }: PageProps<"/[lang]/students/[no]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const s = t.students;
  const [{ no: rawNo }, query] = await Promise.all([params, searchParams]);
  const no = decodeURIComponent(rawNo).toUpperCase();
  const current = await currentSetup();
  const supabase = await createClient();
  // The access rules return the student only to people allowed to see them.
  const student =
    current && STUDENT_NO.test(no) ? (await loadYearStudents(supabase, current.yearId, current.setup)).find((x) => x.no === no) : undefined;
  const back = (
    <Link href={`/${locale}/students`} className="text-sm underline">
      {s.back}
    </Link>
  );
  if (!current || !student) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl space-y-4 p-6">
          <LeafCard>
            <p data-testid="not-found">{s.notFound}</p>
          </LeafCard>
          {back}
        </main>
      </AppShell>
    );
  }
  const manager = can(user, "students.manage");
  const seesGuardians = can(user, "guardians.read", { buildingCode: student.buildingCode });
  const editing = manager && query.edit === "1";
  const errors = s.errors as Record<string, string>;
  const error = typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null;
  const route = student.routeCode ? (await loadRoutes(supabase, current.yearId)).find((r) => r.code === student.routeCode) : undefined;
  const building = current.setup.buildings.find((b) => b.code === student.buildingCode);
  const relations = s.relations as Record<string, string>;

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl space-y-6 p-6">
        {back}
        <div>
          <p className="text-sm text-nvs-grey" dir="ltr">
            {student.no}
          </p>
          <h1 className="text-2xl font-medium" data-testid="student-name">
            {locale === "ar" ? student.nameAr : student.nameEn}
          </h1>
          <p className={locale === "ar" ? "" : "ar"} dir={locale === "ar" ? "ltr" : "rtl"}>
            {locale === "ar" ? student.nameEn : student.nameAr}
          </p>
        </div>
        {query.saved && (
          <p role="status" data-testid="flash">
            {s.saved}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="form-error" className="rounded-lg border border-nvs-red p-3">
            {error}
          </p>
        )}

        {editing ? (
          <LeafCard>
            <StudentForm
              action={saveStudent}
              lang={locale}
              s={{ ...s, relations }}
              student={student}
              classes={current.setup.classes.map((c) => c.code)}
              routes={await loadRoutes(supabase, current.yearId)}
            />
          </LeafCard>
        ) : (
          <>
            <LeafCard>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm" data-testid="student-details">
                <dt className="text-nvs-grey">{s.class}</dt>
                <dd>
                  {student.classCode} ({building?.name ?? student.buildingCode})
                </dd>
                <dt className="text-nvs-grey">{s.bus}</dt>
                <dd>{student.bus ? s.yes : s.noValue}</dd>
                <dt className="text-nvs-grey">{s.route}</dt>
                <dd>{route ? `${route.code} ${locale === "ar" ? route.nameAr : route.nameEn}` : s.busRouteNone}</dd>
                <dt className="text-nvs-grey">{s.status}</dt>
                <dd data-testid="student-status">{student.status === "left" ? `${s.left} (${student.leftOn})` : s.enrolled}</dd>
              </dl>
              {manager && (
                <Link href={`/${locale}/students/${student.no}?edit=1`} className="mt-4 inline-block rounded-full border border-nvs-blue px-4 py-2 text-sm">
                  {s.edit}
                </Link>
              )}
            </LeafCard>
            <LeafCard>
              <h2 className="font-medium">{s.guardians}</h2>
              {!seesGuardians ? (
                <p className="mt-2 text-sm text-nvs-grey">{s.phonesHidden}</p>
              ) : student.guardians.length === 0 ? (
                <p className="mt-2 text-sm">{s.noGuardians}</p>
              ) : (
                <ul className="mt-3 space-y-3 text-sm" data-testid="guardians">
                  {student.guardians.map((g, i) => (
                    <li key={i} className="rounded-lg border border-nvs-line p-3">
                      <p className="font-medium">{g.name}</p>
                      <p>
                        {relations[g.relation]} ·{" "}
                        <a href={`tel:${g.phone}`} dir="ltr" className="underline">
                          {formatPhone(g.phone)}
                        </a>
                      </p>
                      {g.mayCollect && <p className="text-nvs-grey">{s.mayCollect}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </LeafCard>
            {attendanceAccess(user).sees(student.buildingCode) && (
              <StudentHistory
                yearId={current.yearId}
                studentNo={student.no}
                opensDocs={can(user, "absencedocs.read", { buildingCode: student.buildingCode })}
              />
            )}
            {can(user, "lessons.read", { buildingCode: student.buildingCode }) && (
              <StudentSubjects building={student.buildingCode} studentNo={student.no} targets={current.setup.targets} />
            )}
            {can(user, "followup.read", { buildingCode: student.buildingCode }) && (
              <StudentFollowUp
                yearId={current.yearId}
                setup={current.setup}
                studentNo={student.no}
                marks={await loadMarksOf(supabase, current.yearId, student.no)}
                writes={can(user, "contacts.write", { buildingCode: student.buildingCode })}
              />
            )}
          </>
        )}
      </main>
    </AppShell>
  );
}

export default function StudentPage(props: PageProps<"/[lang]/students/[no]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <StudentContent {...props} />
    </Suspense>
  );
}
