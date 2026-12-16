import Link from "next/link";
import { Suspense } from "react";
import { Flash, MarkOption, StatusPill } from "@/components/attendance/Parts";
import { button, buttonLight, dateParam, input, stamp, stampDate } from "@/components/attendance/text";
import { clock, fill } from "@/components/control/text";
import { PageLoading } from "@/components/PageLoading";
import { AppShell, LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { attendanceAccess, eventFor, loadRegisterDay } from "@/lib/attendance/load";
import { DOC_TYPES, registerPhase } from "@/lib/attendance/rules";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { bellTable, isTeachingDay } from "@/lib/control/engine";
import { currentSetup, isoToday } from "@/lib/control/load";
import { loadSigned } from "@/lib/signature/load";
import { signedField } from "@/lib/signature/rules";
import { createClient } from "@/lib/supabase/server";
import { schoolMinutes } from "@/lib/time/school-date";
import { saveRegister, uploadDocument } from "../actions";
import { SignedLines, SignNote } from "@/components/signature/Signed";

async function RegisterContent({ params, searchParams }: PageProps<"/[lang]/attendance/[class]">) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const user = await requireUser(locale);
  const [{ class: rawClass }, query] = await Promise.all([params, searchParams]);
  const s = t.attendance;
  const statuses = s.statuses as Record<string, string>;
  const docTypes = s.docTypes as Record<string, string>;
  const errors = s.errors as Record<string, string>;
  const error = typeof query.error === "string" ? (errors[query.error] ?? errors.invalid) : null;
  const current = await currentSetup();
  const code = decodeURIComponent(rawClass).toUpperCase();
  const cls = current?.setup.classes.find((c) => c.code === code);
  const access = attendanceAccess(user);
  const today = isoToday();
  const date = dateParam(query.date, today);
  const ar = locale === "ar";

  if (!current || !cls || !access.sees(cls.buildingCode)) {
    return (
      <AppShell user={user}>
        <main className="mx-auto max-w-3xl p-6">
          <LeafCard>
            <p data-testid="not-found">{current ? s.errors.class_unknown : s.noYear}</p>
          </LeafCard>
        </main>
      </AppShell>
    );
  }

  const phase = registerPhase(date, today, schoolMinutes(), bellTable(current.setup.bells), cls.schedule);
  const schoolDay = isTeachingDay(date, current.setup);
  const supabase = await createClient();
  const day = await loadRegisterDay(supabase, current.yearId, [cls.code], date);
  const register = day.registers.get(cls.code);
  const done = register?.completedAt ?? null;
  const completion = register && done ? signedField(await loadSigned(supabase, "attendance_registers", [register.id]), "completed_at") : undefined;
  const corrects = access.corrects(cls.buildingCode);
  const editable = corrects && schoolDay && phase !== "future" && phase !== "not_open" && day.students.length > 0;
  const excused = day.students.filter((x) => day.entries.get(x.id)?.status === "excused");
  const opensDocs = can(user, "absencedocs.read", { buildingCode: cls.buildingCode });
  const time = (event: string) => clock(eventFor(current.setup, event, cls.schedule) ?? NaN);
  const name = (x: { nameEn: string; nameAr: string }) => (ar ? x.nameAr : x.nameEn);
  const ok = query.completed ? s.completed : query.uploaded ? s.docUploaded : query.saved ? s.saved : null;
  const state = done
    ? stampDate(done) === date
      ? fill(s.completedAt, { time: stamp(done) })
      : fill(s.completedLater, { date: stampDate(done) })
    : register
      ? s.inProgress
      : s.notStarted;
  const reasonPhase = phase === "past" || phase === "after_deadline";

  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <Link href={`/${locale}/attendance?building=${cls.buildingCode}&date=${date}`} className="text-sm underline">
          {s.back}
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">{fill(s.registerTitle, { class: cls.code })}</h1>
            <p className="mt-1 text-sm text-nvs-grey">
              <bdi>{date}</bdi> · <span data-testid="register-state">{state}</span>
            </p>
          </div>
          <Link href={`/${locale}/attendance/print/register?class=${cls.code}&date=${date}`} className={buttonLight}>
            {s.printRegister}
          </Link>
        </div>
        <Flash ok={ok} error={error} />

        {!schoolDay || phase === "future" ? (
          <LeafCard className="mt-4">{phase === "future" ? s.future : s.noDay}</LeafCard>
        ) : (
          <>
            {phase === "not_open" && (
              <p className="mt-3 rounded-lg border border-nvs-line bg-white p-3 text-sm" data-testid="not-open">
                {fill(s.notOpen, { time: time("ASM_END") })}
              </p>
            )}
            {!corrects && <p className="mt-3 text-sm text-nvs-grey">{s.readOnly}</p>}
            {editable && reasonPhase && (
              <p className="mt-3 rounded-lg border border-nvs-line bg-white p-3 text-sm" data-testid="phase-note">
                {phase === "past" ? s.pastDay : fill(s.afterDeadline, { time: time("ATT_DEADLINE") })}
              </p>
            )}
            {day.students.length === 0 ? (
              <LeafCard className="mt-4">{s.noStudents}</LeafCard>
            ) : (
              <form action={saveRegister} className="mt-4">
                <input type="hidden" name="lang" value={locale} />
                <input type="hidden" name="class" value={cls.code} />
                <input type="hidden" name="date" value={date} />
                <ul className="space-y-2" data-testid="register">
                  {day.students.map((x) => {
                    const entry = day.entries.get(x.id);
                    const shown = entry?.status ?? "present";
                    const own = editable && shown !== "late" && shown !== "left_early";
                    return (
                      <li key={x.id} className="group rounded-leaf border border-nvs-line bg-white p-3" data-testid={`mark-${x.no}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0">
                            {name(x)}
                            {x.bus && <span className="ms-2 text-xs text-nvs-grey">{t.students.bus}</span>}
                          </span>
                          {own ? (
                            <span className="flex flex-wrap gap-2" role="radiogroup" aria-label={name(x)}>
                              <input type="hidden" name={`o_${x.id}`} value={entry?.status ?? ""} />
                              <input type="hidden" name={`q_${x.id}`} value={entry?.excuseReason ?? ""} />
                              {(["present", "absent", "excused"] as const).map((v) => (
                                <MarkOption key={v} name={`s_${x.id}`} value={v} label={statuses[v]} checked={shown === v} />
                              ))}
                            </span>
                          ) : entry || done ? (
                            <StatusPill status={shown} label={statuses[shown]} time={entry?.arrivedAt} />
                          ) : null}
                        </div>
                        {own && (
                          <label className="mt-2 hidden flex-col gap-1 text-sm group-has-[input[value=excused]:checked]:flex">
                            {s.excuseReason}
                            <input type="text" name={`r_${x.id}`} defaultValue={entry?.excuseReason ?? ""} maxLength={300} className={input} />
                          </label>
                        )}
                        {!own && entry?.status === "excused" && entry.excuseReason && <p className="mt-1 text-sm text-nvs-grey">{entry.excuseReason}</p>}
                        {entry?.changeReason && <p className="mt-1 text-xs text-nvs-grey">{fill(s.changedBecause, { reason: entry.changeReason })}</p>}
                      </li>
                    );
                  })}
                </ul>
                {editable && (
                  <div className="mt-4 space-y-4">
                    {reasonPhase && (
                      <label className="flex flex-col gap-1 text-sm">
                        {s.changeReason}
                        <input type="text" name="changeReason" maxLength={300} className={input} />
                      </label>
                    )}
                    <div className="flex flex-wrap gap-3">
                      {!done && (
                        <button type="submit" name="intent" value="complete" className={button}>
                          {s.complete}
                        </button>
                      )}
                      <button type="submit" name="intent" value="save" className={done ? button : buttonLight}>
                        {s.save}
                      </button>
                    </div>
                  </div>
                )}
                <SignNote className="mt-2" />
              </form>
            )}

            {completion && (
              <div className="mt-4">
                <SignedLines items={[{ signed: completion }]} />
              </div>
            )}

            {excused.length > 0 && (
              <LeafCard className="mt-6">
                <h2 className="font-medium">{s.docsTitle}</h2>
                <p className="mt-1 text-sm text-nvs-grey">{s.docsNote}</p>
                <ul className="mt-3 space-y-4">
                  {excused.map((x) => {
                    const doc = day.entries.get(x.id)!.documentId;
                    return (
                      <li key={x.id} data-testid={`doc-${x.no}`}>
                        <p className="text-sm">
                          <span className="font-medium">{name(x)}</span> · <span data-testid="doc-state">{doc ? s.docAttached : s.docPending}</span>
                          {doc && opensDocs && (
                            <a href={`/api/absence-documents/${doc}?lang=${locale}`} target="_blank" rel="noreferrer" className="ms-2 underline">
                              {s.docOpen}
                            </a>
                          )}
                        </p>
                        {!doc && editable && (
                          <form action={uploadDocument} className="mt-2 flex flex-wrap items-end gap-3">
                            <input type="hidden" name="lang" value={locale} />
                            <input type="hidden" name="class" value={cls.code} />
                            <input type="hidden" name="date" value={date} />
                            <input type="hidden" name="student" value={x.id} />
                            <label className="flex flex-col gap-1 text-sm">
                              {s.docType}
                              <select name="type" className={input}>
                                {DOC_TYPES.map((d) => (
                                  <option key={d} value={d}>
                                    {docTypes[d]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="flex flex-col gap-1 text-sm">
                              {s.docFrom}
                              <input type="date" name="from" defaultValue={date} required className={input} />
                            </label>
                            <label className="flex flex-col gap-1 text-sm">
                              {s.docTo}
                              <input type="date" name="to" defaultValue={date} required className={input} />
                            </label>
                            <label className="flex flex-col gap-1 text-sm">
                              {s.docFile}
                              <input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required className={`${input} max-w-full`} />
                            </label>
                            <button type="submit" className={buttonLight}>
                              {s.docUpload}
                            </button>
                            <SignNote className="w-full" />
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </LeafCard>
            )}
          </>
        )}
      </main>
    </AppShell>
  );
}

export default function RegisterPage(props: PageProps<"/[lang]/attendance/[class]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RegisterContent {...props} />
    </Suspense>
  );
}
