import { decodeXml } from "@/lib/setup/xlsx";
import type { RawLesson } from "./types";

/**
 * Reads the XML file that aSc Timetables exports: lists of subjects, teachers, rooms, classes and
 * groups, the lessons (who teaches what to whom) and the cards (when and where). Written from the
 * published layout of the export; to be confirmed with a real file from the timetable coordinator.
 */

export class TimetableReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimetableReadError";
  }
}

type Attrs = Record<string, string>;

/** The text of the file in the encoding its first line declares (UTF-8 without one). */
export function decodeXmlFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const label = /encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    throw new TimetableReadError(`Unknown encoding ${label}`);
  }
}

/** Every <tag ...> with its attributes, names in lower case. */
function elements(xml: string, tag: string): Attrs[] {
  return [...xml.matchAll(new RegExp(`<${tag}(\\s(?:[^>"']|"[^"]*"|'[^']*')*)/?>`, "gi"))].map((m) => {
    const attrs: Attrs = {};
    for (const a of m[1].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].toLowerCase()] = decodeXml(a[2] ?? a[3] ?? "").trim();
    return attrs;
  });
}

const ids = (value: string | undefined) => (value ?? "").split(",").map((v) => v.trim()).filter(Boolean);
const byId = (rows: Attrs[]) => new Map(rows.map((r) => [r.id, r]));

export interface AscRead {
  lessons: RawLesson[];
  /** Cards without a class (duties, coordination hours): not lessons. */
  withoutClass: number;
}

/** `weekdays`: the school's weekdays in order (the first day of the file is the first of them). */
export function readAsc(bytes: Uint8Array, weekdays: number[]): AscRead {
  const xml = decodeXmlFile(bytes).replace(/<!--[\s\S]*?-->/g, "");
  if (!/<timetable[\s>]/i.test(xml)) throw new TimetableReadError("Not an aSc timetable file");
  const subjects = byId(elements(xml, "subject"));
  const teachers = byId(elements(xml, "teacher"));
  const rooms = byId(elements(xml, "classroom"));
  const classes = byId(elements(xml, "class"));
  const groups = byId(elements(xml, "group"));
  const lessons = byId(elements(xml, "lesson"));
  const teacherName = (id: string) => {
    const x = teachers.get(id);
    return x ? x.name || [x.firstname, x.lastname].filter(Boolean).join(" ") || x.short || "" : "";
  };

  // A card can cover several periods (double lessons): one entry per period, never twice.
  const slots = new Map<string, RawLesson>();
  let withoutClass = 0;
  for (const card of elements(xml, "card")) {
    const lesson = lessons.get(card.lessonid);
    if (!lesson) continue;
    const classIds = ids(lesson.classids ?? lesson.classid);
    if (!classIds.length) {
      withoutClass++;
      continue;
    }
    const first = Number(card.period);
    const length = Math.max(1, Math.trunc(Number(lesson.periodspercard || lesson.durationperiods || 1)) || 1);
    // "10000" = first day; "10100" = first and third day.
    const days = [...(card.days ?? "")].flatMap((c, i) => (c === "1" ? [i] : []));
    const roomText = ids(card.classroomids).map((id) => rooms.get(id)?.short || rooms.get(id)?.name || "").filter(Boolean).join(", ");
    for (const classId of classIds) {
      const cls = classes.get(classId);
      const classGroups = ids(lesson.groupids).map((id) => groups.get(id)).filter((g) => g && g.classid === classId);
      const group = classGroups.filter((g) => g && g.entireclass !== "1").map((g) => g!.name).join(" + ");
      for (const day of days.length ? days : [-1]) {
        for (let p = 0; p < length; p++) {
          const period = Number.isInteger(first) && first > 0 ? first + p : null;
          const weekday = weekdays[day] ?? null;
          const key = `${lesson.id}|${classId}|${day}|${period}`;
          if (slots.has(key)) continue;
          slots.set(key, {
            classText: cls?.short || cls?.name || "",
            weekday,
            period,
            subjectText: subjects.get(lesson.subjectid)?.name || subjects.get(lesson.subjectid)?.short || "",
            teachers: ids(lesson.teacherids ?? lesson.teacherid).map(teacherName).filter(Boolean),
            room: roomText,
            group,
          });
        }
      }
    }
  }
  return { lessons: [...slots.values()], withoutClass };
}
