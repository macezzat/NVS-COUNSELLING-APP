import { clock, fill } from "@/components/control/text";
import type { Lesson } from "@/lib/lessons/load";
import { LESSON_STATE_CLASS, type LessonStrings } from "./text";

export function LessonStatePill({ lesson, s }: { lesson: Pick<Lesson, "state">; s: LessonStrings }) {
  return (
    <span data-testid="lesson-state" className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${LESSON_STATE_CLASS[lesson.state]}`}>
      {s.states[lesson.state]}
    </span>
  );
}

/** Class, subject, times, room, teachers and cover of one lesson. */
export function LessonHead({ lesson, s, ar }: { lesson: Lesson; s: LessonStrings; ar: boolean }) {
  const names = (en: string[], arabic: string[]) => en.map((n, i) => (ar && arabic[i] ? arabic[i] : n)).join(ar ? "، " : ", ");
  const teachers = names(lesson.teachers_en, lesson.teachers_ar);
  return (
    <div className="min-w-0">
      <p className="font-medium">
        <bdi>{lesson.class_code}</bdi> · {ar && lesson.subject_ar ? lesson.subject_ar : lesson.subject_en}
        {lesson.group_code && <span className="ms-2 text-sm text-nvs-grey">{fill(s.group, { group: lesson.group_code })}</span>}
      </p>
      <p className="mt-0.5 text-sm text-nvs-grey">
        {fill(s.period, { n: lesson.period })} ·{" "}
        <bdi dir="ltr">
          {clock(lesson.times.start)}-{clock(lesson.times.end)}
        </bdi>
        {lesson.room && <> · {fill(s.room, { room: lesson.room })}</>}
      </p>
      <p className="text-sm text-nvs-grey">
        {teachers || s.noTeacher}
        {lesson.covers_en.length > 0 && <> · {fill(s.coveredBy, { name: names(lesson.covers_en, lesson.covers_ar) })}</>}
      </p>
    </div>
  );
}
