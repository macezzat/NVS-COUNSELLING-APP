import { describe, expect, it } from "vitest";
import { calendarFile, entryId, fold } from "./ics";
import { allApproved, at, availability, freeTimes, local, noticeHours, overlaps, replyDue, schoolDay, type Busy } from "./rules";

// Invented year: weekend Friday and Saturday, a holiday on Wednesday 16 and Thursday 17 December 2026.
const setup = {
  year: {
    name: "2026-2027", adminReturn: "", staffReturn: "2026-08-25", firstDay: "2026-09-01", t1Start: "", t1End: "", t2Start: "", t2End: "",
    lastDay: "2027-06-17", staffLast: "", weekendDays: [5, 6], schoolDays: null,
  },
  calendar: [{ from: "2026-12-16", to: "2026-12-17", nameEn: "National Day", nameAr: "", kind: "Public holiday", noSchool: true }],
};
const limit = { days: 1, minutes: 120 };
const due = (sent: [string, string], start: [string, string], l = limit as { days: number | null; minutes: number | null }) => {
  const d = replyDue(at(...sent), at(...start), setup, l);
  return d === null ? null : Object.values(local(d)).join(" ");
};

describe("times", () => {
  it("turns Bahrain dates and times into moments and back", () => {
    expect(new Date(at("2026-12-07", "09:30")).toISOString()).toBe("2026-12-07T06:30:00.000Z");
    expect(local(at("2026-12-07", "01:15"))).toEqual({ date: "2026-12-07", time: "01:15" });
  });
  it("knows school days", () => {
    expect(["2026-12-15", "2026-12-16", "2026-12-18", "2027-07-01"].map((d) => schoolDay(d, setup))).toEqual([true, false, false, false]);
  });
});

describe("answer deadline", () => {
  it("is one school day later at the same time", () => {
    expect(due(["2026-12-07", "09:30"], ["2026-12-14", "10:00"])).toBe("2026-12-08 09:30");
  });
  it("skips the weekend and holidays", () => {
    expect(due(["2026-12-10", "13:00"], ["2026-12-20", "10:00"])).toBe("2026-12-13 13:00"); // Thursday to Sunday
    expect(due(["2026-12-15", "13:00"], ["2026-12-24", "10:00"])).toBe("2026-12-20 13:00"); // over the holiday and the weekend
    expect(due(["2026-12-11", "20:00"], ["2026-12-24", "10:00"])).toBe("2026-12-13 20:00"); // sent on a Friday
  });
  it("is two hours before the meeting when that is sooner", () => {
    expect(due(["2026-12-07", "09:30"], ["2026-12-08", "10:00"])).toBe("2026-12-08 08:00");
    expect(due(["2026-12-10", "13:00"], ["2026-12-11", "10:00"])).toBe("2026-12-11 08:00");
  });
  it("is the start for a meeting called less than two hours before", () => {
    expect(due(["2026-12-07", "09:30"], ["2026-12-07", "11:30"])).toBe("2026-12-07 11:30");
    expect(due(["2026-12-07", "09:30"], ["2026-12-07", "10:00"])).toBe("2026-12-07 10:00");
  });
  it("is empty without the targets", () => {
    expect(due(["2026-12-07", "09:30"], ["2026-12-14", "10:00"], { days: null, minutes: 120 })).toBeNull();
    expect(due(["2026-12-07", "09:30"], ["2026-12-14", "10:00"], { days: 1, minutes: null })).toBeNull();
  });
});

const busy = (staffId: string, date: string, from: string, to: string, soft = false): Busy => ({ staffId, start: at(date, from), end: at(date, to), soft });
const DAY = "2026-12-07";

describe("clashes and free times", () => {
  it("lets one meeting start when another ends", () => {
    const a = { start: at(DAY, "09:00"), end: at(DAY, "09:30") };
    expect(overlaps(a, { start: at(DAY, "09:30"), end: at(DAY, "10:00") })).toBe(false);
    expect(overlaps(a, { start: at(DAY, "09:29"), end: at(DAY, "10:00") })).toBe(true);
  });
  it("tells busy from on duty", () => {
    const span = { start: at(DAY, "09:00"), end: at(DAY, "09:30") };
    const list = [busy("a", DAY, "09:20", "09:40"), busy("b", DAY, "09:00", "09:05", true), busy("a", DAY, "09:00", "09:05", true)];
    expect(["a", "b", "c"].map((p) => availability(p, span, list))).toEqual(["busy", "duty", "free"]);
  });
  it("finds the first times free for everyone, also with the periods of schedules A and B", () => {
    // a teaches period 3 of schedule A (9:45-10:30), b period 3 of schedule B (9:15-10:00).
    const list = [busy("a", DAY, "07:00", "09:15"), busy("a", DAY, "09:45", "10:30"), busy("b", DAY, "09:15", "10:00")];
    const times = freeTimes(["a", "b"], list, [DAY], { from: 420, to: 870 }, 30, at(DAY, "06:00"));
    expect(times.map((x) => local(x.start).time)).toEqual(["10:30", "11:00"]);
    expect(freeTimes(["b"], list, [DAY], { from: 420, to: 870 }, 30, at(DAY, "06:00"), { perDay: 4 }).map((x) => local(x.start).time)).toEqual(["07:00", "07:30", "08:00", "08:30"]);
  });
  it("offers times on duty only when there are not enough free ones, and no time in the past", () => {
    const list = [busy("s", DAY, "07:00", "08:30"), busy("s", DAY, "08:30", "09:00", true)];
    const times = freeTimes(["s"], list, [DAY], { from: 420, to: 570 }, 30, at(DAY, "06:00"));
    expect(times.map((x) => [local(x.start).time, x.onDuty])).toEqual([["08:30", ["s"]], ["09:00", []]]);
    expect(freeTimes(["s"], list, [DAY], { from: 420, to: 570 }, 30, at(DAY, "09:00"))).toEqual([]);
  });
  it("goes on to the next day when one is full", () => {
    const times = freeTimes(["a"], [busy("a", DAY, "00:00", "23:59")], [DAY, "2026-12-08"], { from: 420, to: 870 }, 60, at(DAY, "06:00"));
    expect(times.map((x) => Object.values(local(x.start)).join(" "))).toEqual(["2026-12-08 07:00", "2026-12-08 08:00"]);
  });
});

describe("confirmation", () => {
  it("needs every required person and no optional one", () => {
    expect(allApproved([{ required: true, answer: "approved" }, { required: false, answer: "declined" }])).toBe(true);
    expect(allApproved([{ required: true, answer: "approved" }, { required: true, answer: "waiting" }])).toBe(false);
    expect(allApproved([{ required: true, answer: "other_time" }])).toBe(false);
    expect(allApproved([{ required: false, answer: "approved" }])).toBe(false);
  });
  it("counts the notice given in whole hours", () => {
    expect(noticeHours("2026-12-07T06:30:00Z", "2026-12-08T07:29:00Z")).toBe(24);
    expect(noticeHours("2026-12-08T06:30:00Z", "2026-12-07T07:29:00Z")).toBe(0);
  });
});

describe("calendar file", () => {
  const now = at(DAY, "08:00");
  it("holds a meeting with its place, in both languages", () => {
    const file = calendarFile([{ uid: "m1", start: at(DAY, "09:30"), end: at(DAY, "10:00"), title: "اجتماع المشرفين, الأسبوع", place: "Room 1; B7", sequence: 2 }], now, "Calendar");
    const text = file.replace(/\r\n /g, "");
    expect(text).toContain("DTSTART:20261207T063000Z\r\nDTEND:20261207T070000Z\r\nSEQUENCE:2");
    expect(text).toContain("SUMMARY:اجتماع المشرفين\\, الأسبوع");
    expect(text).toContain("LOCATION:Room 1\\; B7");
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("writes a duty without hours as a whole day", () => {
    const file = calendarFile([{ uid: "d", start: at(DAY, "00:00"), end: at("2026-12-08", "00:00"), allDay: true, title: "Gate" }], now, "Calendar");
    expect(file).toContain("DTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261208");
  });
  it("folds long lines by bytes and keeps ids stable", () => {
    const lines = fold(`SUMMARY:${"مدرسة ".repeat(30)}`).split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(entryId("lesson", "x")).toBe(entryId("lesson", "x"));
    expect(entryId("lesson", "x")).not.toBe(entryId("lesson", "y"));
  });
});
