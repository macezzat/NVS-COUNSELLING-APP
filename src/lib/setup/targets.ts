/**
 * Target and rule codes the app reads (sheet Targets and Rules, 00-FRM-03). Values always come
 * from the workbook; this list only says what kind of value each code must have.
 */
export const TARGET_KINDS = {
  RATE_ABSENCE: "number",
  RATE_LATE: "number",
  RATE_VIOLATION: "number",
  ABS_MILESTONES: "numberList",
  ABS_EXCUSED: "numberList",
  ABS_LONG: "number",
  LATE_REPEAT: "number",
  LATE_DAY: "number",
  LESSON_ATT_MIN: "number",
  LESSON_CHECK_MIN: "number",
  LESSON_MISS_WEEK: "number",
  SUBJ_ABS_LOW: "numberList",
  SUBJ_ABS_HIGH: "numberList",
  SUBJ_EXC_LOW: "numberList",
  SUBJ_EXC_HIGH: "numberList",
  LESSON_LATE: "number",
  LESSON_LATE_MARK: "number",
  MEET_REPLY_DAYS: "number",
  MEET_REPLY_MIN: "number",
  ESC_MONTHS: "number",
  HR_START_DAYS: "number",
  HR_DECIDE_DAYS: "number",
  HR_KNOWN_DAYS: "number",
  HR_COMPLAINT_DAYS: "number",
  PEN_LIFT_SHORT: "number",
  PEN_LIFT_LONG: "number",
  COUNSELLOR_MIN: "number",
  REPORT_ONTIME: "number",
  VERIFY_MATCH: "number",
  SCORE_CAP: "number",
  HYGIENE_MIN: "number",
  SURVEY_MIN: "number",
  LEADERSHIP_MIN: "number",
  REVIEW_GOOD: "number",
  REVIEW_EXC: "number",
  ESCALATION: "text",
  WEEKLY_REVIEW: "text",
  REVIEW_CYCLE: "text",
} as const;

export type TargetCode = keyof typeof TARGET_KINDS;

export const isTargetCode = (code: string): code is TargetCode => Object.hasOwn(TARGET_KINDS, code);

/** "3, 5, 7" -> [3, 5, 7]; null when any part is not a number. */
export function parseNumberList(text: string): number[] | null {
  const parts = text.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const values = parts.map(Number);
  return values.every((v) => Number.isFinite(v)) ? values : null;
}
