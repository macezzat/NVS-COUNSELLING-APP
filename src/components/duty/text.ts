import { fill } from "@/components/control/text";
import type en from "@/i18n/dictionaries/en.json";
import { noBreak } from "@/components/print/Both";
import { warningState } from "@/lib/lessons/follow-up";
import type { WarningRow } from "@/lib/lessons/follow-up-load";

export type DutyStrings = (typeof en)["duty"];
export type LessonStringsOf = (typeof en)["lessons"];

export const levelTitle = (d: DutyStrings, level: number) => d.levels[String(level) as keyof DutyStrings["levels"]];
export const issuerName = (d: DutyStrings, role: string) => d.issuers[role as keyof DutyStrings["issuers"]] ?? role;

export const stateText = (d: DutyStrings, w: WarningRow) => fill(d.states[warningState(w)], { role: issuerName(d, w.issuer_role) });

export const personName = (ar: boolean, nameEn: string | null, nameAr: string | null) => (ar && nameAr ? nameAr : (nameEn ?? ""));

export interface Notice {
  kind: string;
  data: unknown;
}

/** The sentence of a notice, from the figures the scheduled job stored. */
export function noticeText(d: DutyStrings, n: Notice, ar: boolean): string {
  const data = (n.data ?? {}) as Record<string, string | number | undefined>;
  return fill(d.notices[n.kind as keyof DutyStrings["notices"]] ?? "", {
    date: noBreak(String(data.date ?? "")),
    week: noBreak(String(data.week ?? "")),
    building: data.building ?? "",
    lessons: data.lessons ?? 0,
    uncovered: data.uncovered ?? 0,
    name: String((ar && data.nameAr ? data.nameAr : data.nameEn) ?? ""),
    title: data.level ? levelTitle(d, Number(data.level)) : "",
    subject: data.escalation ? d.meetingAbout : (data.subject ?? ""),
    time: data.time ?? "",
    answer: data.answer ? (d.meetingAnswers[String(data.answer) as keyof DutyStrings["meetingAnswers"]] ?? "") : "",
  });
}

/** Notices closed by what the person does on their page (confirming receipt, answering), not by a button. */
export const needsAnswer = (n: Notice) =>
  ["warning", "meeting_request", "meeting_moved", "meeting_reminder", "meeting_final"].includes(n.kind) ||
  // A penalty is closed by confirming receipt; "no penalty" needs none.
  (n.kind === "hr_decision" && (n.data as { decision?: string } | null)?.decision !== "none");

/** Where a notice leads. */
export function noticePath(locale: string, n: Notice): string {
  const data = (n.data ?? {}) as Record<string, string | undefined>;
  if (n.kind.startsWith("warning")) return `/${locale}/warnings/${data.warning}`;
  if (n.kind.startsWith("hr_")) return `/${locale}/hr/cases/${data.case}`;
  if (n.kind.startsWith("meeting")) return `/${locale}/meetings/${data.meeting}`;
  if (n.kind === "deductions") return `/${locale}/lessons/marks`;
  if (n.kind === "uncovered") return `/${locale}/admin/teacher-absences?date=${data.date}`;
  return `/${locale}/lessons/missed?week=${data.week ?? data.date}`;
}
