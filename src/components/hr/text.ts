import { fill } from "@/components/control/text";
import type en from "@/i18n/dictionaries/en.json";
import { taskInfo } from "@/lib/control/definitions";
import type { HrCaseRow, StepRow } from "@/lib/hr/load";
import type { CaseStep } from "@/lib/hr/rules";

export type HrStrings = (typeof en)["hr"];

export const decisionText = (h: HrStrings, decision: string) => h.decisions[decision as keyof HrStrings["decisions"]] ?? decision;

/** Where a case stands: withdrawn, closed and archived, or the steps that may come next. */
export function caseState(h: HrStrings, c: Pick<HrCaseRow, "withdrawn_at" | "archived" | "next">): string {
  if (c.withdrawn_at) return h.withdrawn;
  if (c.archived) return h.archived;
  if (!c.next.length) return h.closed;
  return fill(h.next, { steps: c.next.map((s) => h.steps[s as CaseStep]).join(" / ") });
}

/** The extra line of a step: the decision and its period, or how the person was told. */
export function stepDetail(h: HrStrings, s: StepRow): string {
  if (s.step === "decision" && s.detail.decision) return [decisionText(h, s.detail.decision), s.detail.period].filter(Boolean).join(", ");
  if (s.step === "told") return s.detail.how === "letter" ? fill(h.toldLetter, { ref: s.detail.letter ?? "", date: s.on }) : fill(h.toldReceipt, { date: s.on });
  return "";
}

/** "Task 18: Lead assembly" in the matrix wording, short form. */
export function taskName(no: number, ar: boolean): string {
  try {
    const t = taskInfo(no);
    const title = ar && t.titleAr ? t.titleAr : t.titleEn;
    const i = title.indexOf(": ");
    return i > 0 ? title.slice(0, i) : title;
  } catch {
    return String(no);
  }
}

/** The sentence under a record's name: six months (ESC_MONTHS) or, without the target, this school year. */
export function introText(h: HrStrings, archive: boolean, own: boolean, months: number | null): string {
  if (months === null) return archive ? h.archiveIntroYear : own ? h.myIntroYear : h.recordIntroYear;
  return fill(archive ? h.archiveIntro : own ? h.myIntro : h.recordIntro, { months });
}
