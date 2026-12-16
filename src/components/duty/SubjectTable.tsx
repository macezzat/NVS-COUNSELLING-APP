import Link from "next/link";
import { subjectLimits } from "@/lib/lessons/follow-up";
import type { SubjectRow } from "@/lib/lessons/follow-up-load";
import type { Target } from "@/lib/setup/types";
import { SubjectCount } from "./SubjectCount";
import type { DutyStrings, LessonStringsOf } from "./text";

/** Absences and latenesses per subject; with `students`, one line per student and subject. */
export function SubjectTable({ rows, targets, d, s, locale, students }: { rows: SubjectRow[]; targets: Target[]; d: DutyStrings; s: LessonStringsOf; locale: string; students: boolean }) {
  const ar = locale === "ar";
  const head = "border border-nvs-blue bg-nvs-blue p-2 text-start font-medium text-white";
  const cell = "border border-nvs-line p-2 align-top";
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse bg-white text-sm" data-testid="subject-table">
        <thead>
          <tr>
            {[...(students ? [s.student, s.class] : []), s.subject, d.weekly, d.unexcusedHead, d.excusedHead, d.lateHead].map((h) => (
              <th key={h} className={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const limits = subjectLimits(targets, r.weekly);
            return (
              <tr key={`${r.student_no}-${r.subject_code}`} data-testid={`subject-${r.student_no}-${r.subject_code}`}>
                {students && (
                  <>
                    <td className={cell}>
                      <Link className="underline" href={`/${locale}/students/${r.student_no}`}>
                        {ar ? r.name_ar : r.name_en}
                      </Link>
                    </td>
                    <td className={cell}>
                      <bdi>{r.class_code}</bdi>
                    </td>
                  </>
                )}
                <td className={cell}>{ar && r.subject_ar ? r.subject_ar : r.subject_en}</td>
                <td className={cell}>{r.weekly}</td>
                <td className={cell} data-testid="unexcused">
                  <SubjectCount n={r.unexcused} limits={limits.unexcused} d={d} />
                </td>
                <td className={cell} data-testid="excused">
                  <SubjectCount n={r.excused} limits={limits.excused} d={d} />
                </td>
                <td className={cell} data-testid="late">
                  {r.late}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
