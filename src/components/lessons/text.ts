import { fill } from "@/components/control/text";
import type en from "@/i18n/dictionaries/en.json";
import type { DayCheck } from "@/lib/control/engine";
import type { LessonState } from "@/lib/lessons/rules";

export type LessonStrings = (typeof en)["lessons"];

/** "Period 3: in school this morning, but not in the lesson" */
export const checkTitle = (s: LessonStrings, c: Pick<DayCheck, "kind" | "period" | "result">) =>
  `${fill(s.period, { n: c.period })}: ${c.result ? s.results[c.result as keyof LessonStrings["results"]] : s.kinds[c.kind]}`;

export const checkPath = (locale: string, building: string, date: string) => `/${locale}/lessons/building?building=${building}&date=${date}`;

export const LESSON_STATE_CLASS: Record<LessonState, string> = {
  not_started: "bg-gray-100 text-gray-700",
  open: "bg-white text-nvs-blue border border-nvs-blue",
  overdue: "bg-white text-nvs-red border border-nvs-red",
  on_time: "bg-nvs-blue text-white",
  late: "bg-amber-100 text-amber-900",
  missed: "bg-nvs-red text-white",
  filled_later: "bg-amber-100 text-amber-900",
};
