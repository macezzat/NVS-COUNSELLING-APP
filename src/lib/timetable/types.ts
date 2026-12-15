import type { Issue } from "@/lib/setup/types";
import type { Schedule } from "@/lib/time/bell";

export type { Issue };

/** A lesson as written in the file, before its names are matched. */
export interface RawLesson {
  /** Row in the Excel form. */
  row?: number;
  classText: string;
  /** 0 = Sunday ... 6 = Saturday; null when it cannot be read. */
  weekday: number | null;
  period: number | null;
  subjectText: string;
  teachers: string[];
  room: string;
  /** "" for the whole class. */
  group: string;
}

/** One lesson of a class in the week. A class split into groups has one lesson per group. */
export interface TimetableLesson {
  classCode: string;
  weekday: number;
  period: number;
  group: string;
  subjectCode: string;
  room: string | null;
  /** Staff emails; empty for a lesson without a named teacher ("New Teacher"). */
  teachers: string[];
}

export interface TimetableParse {
  /** Null when errors prevented building a usable timetable. */
  lessons: TimetableLesson[] | null;
  issues: Issue[];
}

/** What the names in the file are matched against. */
export interface TimetableContext {
  classes: { code: string; schedule: Schedule }[];
  subjects: { code: string; nameEn: string; timetableNames: string[] }[];
  teachers: { email: string; name: string; timetableName: string }[];
  /** 0 = Sunday ... 6 = Saturday */
  weekendDays: number[];
  /** Periods of each bell schedule. */
  periods: Record<Schedule, number[]>;
}
