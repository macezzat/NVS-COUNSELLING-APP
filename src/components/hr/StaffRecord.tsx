import Link from "next/link";
import { stamp, stampDate } from "@/components/attendance/text";
import { fill } from "@/components/control/text";
import { levelTitle, stateText } from "@/components/duty/text";
import { LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { weekEnd } from "@/lib/lessons/follow-up";
import type { HrCaseRow, LateDutyRow } from "@/lib/hr/load";
import type { WarningRow } from "@/lib/lessons/follow-up-load";
import { caseState, decisionText, taskName } from "./text";

export interface RecordData {
  warnings: WarningRow[];
  late: LateDutyRow[];
  cases: HrCaseRow[];
  acks: { id: string; code: string; version: number; ref_entity: string | null; accepted_at: string }[] | null;
}

/** The sections of a staff record: escalations, late duties, HR cases and (current record only) acknowledgements. */
export async function StaffRecord({ data, archive }: { data: RecordData; archive: boolean }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const [h, d, ar] = [t.hr, t.duty, locale === "ar"];
  const head = (text: string) => <h2 className="mt-6 mb-2 text-lg font-medium">{text}</h2>;
  const empty = (text: string, id: string) => (
    <LeafCard>
      <p className="text-sm" data-testid={id}>
        {text}
      </p>
    </LeafCard>
  );

  return (
    <>
      {head(h.escalations)}
      {!data.warnings.length ? (
        empty(h.noEscalations, "no-escalations")
      ) : (
        <ul className="space-y-2" data-testid="record-escalations">
          {data.warnings.map((w) => (
            <li key={w.id}>
              <LeafCard>
                <p className="text-sm font-medium">
                  {fill(d.level, { n: w.level })} · {levelTitle(d, w.level)}
                </p>
                <p className="text-sm text-nvs-grey">
                  {ar && w.department_ar ? w.department_ar : w.department_en} · {fill(d.week, { from: w.week_start, to: weekEnd(w.week_start) })}
                </p>
                <p className="text-sm">
                  {stateText(d, w)}
                  {w.outcome && ` · ${d.outcomes[w.outcome as keyof typeof d.outcomes]}`}
                </p>
                {!archive && (
                  <Link href={`/${locale}/warnings/${w.id}`} className="text-sm underline">
                    {d.openWarning}
                  </Link>
                )}
                {archive && w.reply && <p className="mt-1 whitespace-pre-line text-sm">{w.reply}</p>}
                {archive && w.outcome_text && <p className="mt-1 whitespace-pre-line text-sm">{w.outcome_text}</p>}
              </LeafCard>
            </li>
          ))}
        </ul>
      )}

      {head(h.lateDuties)}
      <p className="mb-2 text-sm text-nvs-grey">{h.lateIntro}</p>
      {!data.late.length ? (
        empty(h.noLateDuties, "no-late-duties")
      ) : (
        <LeafCard>
          <ul className="divide-y divide-nvs-line text-sm" data-testid="record-late">
            {data.late.map((l) => (
              <li key={l.id} className="py-2">
                <bdi>{l.on_date}</bdi> · {l.building_code} · {fill(h.taskN, { n: l.task_no })}: {taskName(l.task_no, ar)}
                {l.slot && ` (${l.slot})`}
                <span className="text-nvs-grey">
                  {" · "}
                  {fill(h.due, { time: stamp(l.due_at) })} · {l.done_at ? fill(h.done, { time: stamp(l.done_at) }) : h.notDone} · {fill(d.level, { n: l.level })}
                  {l.covering && ` · ${h.covering}`}
                </span>
              </li>
            ))}
          </ul>
        </LeafCard>
      )}

      {head(h.cases)}
      {!data.cases.length ? (
        empty(h.noCases, "no-cases")
      ) : (
        <ul className="space-y-2" data-testid="record-cases">
          {data.cases.map((c) => (
            <li key={c.id}>
              <LeafCard>
                <p className="text-sm font-medium">
                  {h.kinds[c.kind as "hr" | "principal"]}
                  {c.decision && ` · ${decisionText(h, c.decision)}`}
                </p>
                <p className="text-sm text-nvs-grey">{fill(h.caseOf, { n: c.level, week: c.week_start })}</p>
                <p className="text-sm">{caseState(h, c)}</p>
                <Link href={`/${locale}/hr/cases/${c.id}`} className="text-sm underline">
                  {h.openCase}
                </Link>
              </LeafCard>
            </li>
          ))}
        </ul>
      )}

      {data.acks && (
        <>
          {head(h.acks)}
          {!data.acks.length ? (
            empty(h.noAcks, "no-acks")
          ) : (
            <LeafCard>
              <ul className="divide-y divide-nvs-line text-sm" data-testid="record-acks">
                {data.acks.map((a) => (
                  <li key={a.id} className="py-2">
                    <bdi>{stampDate(a.accepted_at)}</bdi> · {a.ref_entity ? h.ackReceipt : fill(h.ackText, { code: a.code, v: a.version })}
                  </li>
                ))}
              </ul>
            </LeafCard>
          )}
        </>
      )}
    </>
  );
}
