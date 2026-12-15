import { LeafCard } from "@/components/shell/AppShell";
import { getDictionary, getLocale } from "@/i18n/dictionaries";
import { createClient } from "@/lib/supabase/server";
import { StatusPill } from "./Parts";

/** A student's absences and late arrivals this year, newest first, with documents for those allowed. */
export async function StudentHistory({ yearId, studentNo, opensDocs }: { yearId: string; studentNo: string; opensDocs: boolean }) {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const s = t.attendance;
  const statuses = s.statuses as Record<string, string>;
  const reasons = t.late.reasons as Record<string, string>;
  const supabase = await createClient();
  const { data } = await supabase
    .from("attendance_entries")
    .select("id, status, excuse_reason, document_id, late_arrivals(arrived_at, reason_code, reason_text), students!inner(student_no), attendance_registers!inner(on_date, academic_year_id)")
    .eq("students.student_no", studentNo)
    .eq("attendance_registers.academic_year_id", yearId)
    .neq("status", "present");
  const rows = [...(data ?? [])].sort((a, b) => b.attendance_registers.on_date.localeCompare(a.attendance_registers.on_date));
  const counts = Object.entries(statuses)
    .map(([k, label]) => ({ label, n: rows.filter((r) => r.status === k).length }))
    .filter((c) => c.n > 0);
  return (
    <LeafCard>
      <h2 className="font-medium">{s.historyTitle}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm">{s.historyNone}</p>
      ) : (
        <div data-testid="history">
          <p className="mt-2 text-sm">{counts.map((c) => `${c.label}: ${c.n}`).join(" · ")}</p>
          <ul className="mt-3 divide-y divide-nvs-line text-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
                <bdi>{r.attendance_registers.on_date}</bdi>
                <StatusPill status={r.status} label={statuses[r.status]} time={r.status === "late" ? r.late_arrivals?.arrived_at.slice(0, 5) : null} />
                <span className="text-nvs-grey">
                  {r.status === "excused" && r.excuse_reason}
                  {r.status === "late" && r.late_arrivals && `${reasons[r.late_arrivals.reason_code]}${r.late_arrivals.reason_text ? `: ${r.late_arrivals.reason_text}` : ""}`}
                </span>
                {r.status === "excused" &&
                  (r.document_id ? (
                    opensDocs && (
                      <a href={`/api/absence-documents/${r.document_id}?lang=${locale}`} target="_blank" rel="noreferrer" className="underline">
                        {s.docOpen}
                      </a>
                    )
                  ) : (
                    <span>{s.docPending}</span>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </LeafCard>
  );
}
