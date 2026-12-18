/**
 * The HR record (build step 8C, part 2), pure. Decided by the Principal, 16 and 18 Dec 2026 (docs/DECISIONS.md):
 * escalations count for the last ESC_MONTHS months, then move to an archive only HR opens; HR gives the penalties,
 * the Principal may end level 3 with a written warning; both follow the same steps (told, complaint, lifting).
 * The database (supabase/migrations/20261218091000_hr_functions.sql) applies the same rules: change both together.
 * The time limits follow Law 36 of 2012, Art. 76 to 78, as the plan read them; the school's lawyer is to confirm.
 */
import type { Target } from "@/lib/setup/types";

const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: string, n: number) => toIso(toDay(date) + n * 86_400_000);

/** Calendar months later; a day the month does not have becomes its last day (as Postgres `date + interval 'n months'`). */
export function addMonths(date: string, n: number): string {
  const y = +date.slice(0, 4);
  const m = +date.slice(5, 7) - 1 + n;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return toIso(Date.UTC(year, month, Math.min(+date.slice(8, 10), last)));
}

export interface HrLimits {
  /** Months an escalation counts and stays in the current record (ESC_MONTHS). */
  escMonths: number | null;
  /** Days from when the fault became known to the fault in writing (HR_START_DAYS). */
  startDays: number | null;
  /** Days from the hearing to the decision (HR_DECIDE_DAYS). */
  decideDays: number | null;
  /** Days from when the fault became known after which no penalty is given (HR_KNOWN_DAYS). */
  knownDays: number | null;
  /** Working days after being told in which a complaint is accepted (HR_COMPLAINT_DAYS). */
  complaintDays: number | null;
  /** Months after which a warning or notice is lifted (PEN_LIFT_SHORT), and the other penalties (PEN_LIFT_LONG). */
  liftShort: number | null;
  liftLong: number | null;
}

export function hrLimits(targets: Pick<Target, "code" | "valueNumber">[]): HrLimits {
  const n = (code: string) => {
    const v = targets.find((t) => t.code === code)?.valueNumber;
    return v != null && v > 0 ? v : null;
  };
  return {
    escMonths: n("ESC_MONTHS"), startDays: n("HR_START_DAYS"), decideDays: n("HR_DECIDE_DAYS"), knownDays: n("HR_KNOWN_DAYS"),
    complaintDays: n("HR_COMPLAINT_DAYS"), liftShort: n("PEN_LIFT_SHORT"), liftLong: n("PEN_LIFT_LONG"),
  };
}

// ---------------------------------------------------------------------------
// Escalations: the last six months
// ---------------------------------------------------------------------------

/**
 * Whether an escalation issued on `issuedOn` still counts on `today` (and is in the current record).
 * Without ESC_MONTHS the year's escalations count, as before (`sameYear`).
 */
export function counts(issuedOn: string, today: string, months: number | null, sameYear: boolean): boolean {
  return months === null ? sameYear : today < addMonths(issuedOn, months);
}

export interface EarlierEscalation {
  issuedOn: string;
  sameYear: boolean;
  cancelled: boolean;
}

/** The level of a new escalation: one more than those that still count and were not cancelled, at most 4 (HR). */
export const levelNow = (earlier: EarlierEscalation[], today: string, months: number | null) =>
  Math.min(4, earlier.filter((e) => !e.cancelled && counts(e.issuedOn, today, months, e.sameYear)).length + 1);

// ---------------------------------------------------------------------------
// The HR stage and the Principal's written warning
// ---------------------------------------------------------------------------

/** Art. 75; "written_warning" is the Principal's at level 3 (decision of 16 Dec 2026). */
export const DECISIONS = ["none", "verbal_warning", "written_notice", "bonus_postponed", "suspension", "promotion_postponed", "dismissal"] as const;
export type Decision = (typeof DECISIONS)[number] | "written_warning";

/** Months until a penalty may be lifted; null when nothing is lifted (no penalty, dismissal) or without the targets. */
export function liftMonths(decision: Decision, limits: Pick<HrLimits, "liftShort" | "liftLong">): number | null {
  if (decision === "verbal_warning" || decision === "written_notice" || decision === "written_warning") return limits.liftShort;
  if (decision === "bonus_postponed" || decision === "suspension" || decision === "promotion_postponed") return limits.liftLong;
  return null;
}

/** A day on which the school works: not a weekend day and not a no-school day of the calendar. */
export type WorkingDay = (date: string) => boolean;

/** The last day of a complaint: the `days`-th working day after the person was told. */
export function complaintDue(toldOn: string, days: number, working: WorkingDay): string {
  let d = toldOn;
  for (let n = 0; n < days; ) {
    d = addDays(d, 1);
    if (working(d)) n++;
  }
  return d;
}

export type CaseStep = "fault" | "answer" | "hearing" | "decision" | "told" | "complaint" | "complaint_answer" | "lifted";

export interface CaseFacts {
  kind: "hr" | "principal";
  /** The day the fault became known to HR: the referral or the level 4 escalation; for the Principal's warning, its day. */
  knownOn: string;
  steps: Partial<Record<CaseStep, string>>;
  decision: Decision | null;
  withdrawn: boolean;
}

export interface CaseDates {
  /** Write the fault by. */
  startBy: string | null;
  /** Decide by: the earlier of the hearing + HR_DECIDE_DAYS and known + HR_KNOWN_DAYS. */
  decideBy: string | null;
  complaintBy: string | null;
  liftFrom: string | null;
}

export function caseDates(c: CaseFacts, limits: HrLimits, working: WorkingDay): CaseDates {
  const hr = c.kind === "hr";
  const byHearing = c.steps.hearing && limits.decideDays !== null ? addDays(c.steps.hearing, limits.decideDays) : null;
  const byKnown = limits.knownDays !== null ? addDays(c.knownOn, limits.knownDays) : null;
  const months = c.decision ? liftMonths(c.decision, limits) : null;
  const decided = c.steps.decision ?? (c.kind === "principal" ? c.knownOn : null);
  return {
    startBy: hr && limits.startDays !== null ? addDays(c.knownOn, limits.startDays) : null,
    decideBy: hr ? ([byHearing, byKnown].filter((d): d is string => d !== null).sort()[0] ?? null) : null,
    complaintBy: c.steps.told && limits.complaintDays !== null ? complaintDue(c.steps.told, limits.complaintDays, working) : null,
    liftFrom: decided && months !== null ? addMonths(decided, months) : null,
  };
}

/** Each step needs the one before it; the Principal's warning starts at "told" (fault, hearing and decision are the level 3). */
export function nextSteps(c: CaseFacts, today: string, dates: CaseDates): CaseStep[] {
  if (c.withdrawn || c.steps.lifted) return [];
  const s = c.steps;
  if (c.kind === "hr" && !s.decision) {
    if (!s.fault) return ["fault"];
    return [...(s.answer ? [] : (["answer"] as const)), ...(s.hearing ? [] : (["hearing"] as const)), ...(s.hearing ? (["decision"] as const) : [])];
  }
  const out: CaseStep[] = [];
  const penalty = c.decision !== null && c.decision !== "none";
  if (penalty && !s.told) out.push("told");
  if (s.told && !s.complaint && dates.complaintBy !== null && today <= dates.complaintBy) out.push("complaint");
  if (s.complaint && !s.complaint_answer) out.push("complaint_answer");
  if (s.told && dates.liftFrom !== null && today >= dates.liftFrom && (!s.complaint || s.complaint_answer)) out.push("lifted");
  return out;
}

/** Closed and moved to the archive: lifted, withdrawn, or ESC_MONTHS after a decision with nothing to lift. */
export function archived(c: CaseFacts, today: string, limits: HrLimits): boolean {
  if (c.withdrawn || c.steps.lifted) return true;
  const decided = c.steps.decision ?? (c.kind === "principal" ? c.knownOn : null);
  if (!decided || !(c.decision === "none" || c.decision === "dismissal")) return false;
  return limits.escMonths !== null && today >= addMonths(decided, limits.escMonths);
}

/** Days from `today` to `due`; negative when it has passed. */
export const daysLeft = (today: string, due: string) => Math.round((toDay(due) - toDay(today)) / 86_400_000);
