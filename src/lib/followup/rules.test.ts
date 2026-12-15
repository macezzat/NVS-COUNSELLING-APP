import { describe, expect, it } from "vitest";
import { type DayCase, type DayInput, caseNotices, caseSlot, dayPlan } from "@/lib/control/engine";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import { formatClock } from "@/lib/time/bell";
import { callConfirmation, callState, casesDue, countedDays, daysInARow, followUpCounts, limitsFrom, type Mark, missingContacts, reachesPrincipal } from "./rules";

const DAY = "2026-11-10"; // a Tuesday in term
const { setup } = readYearSetup(buildXlsx(controlTestSheets(DAY)));
if (!setup) throw new Error("The invented workbook does not read.");
const limits = limitsFrom(setup.targets);
const T2 = "2027-02-01";

const days = (status: string, month: string, n: number, from = 1): Mark[] =>
  Array.from({ length: n }, (_, i) => ({ date: `${month}-${String(from + i).padStart(2, "0")}`, status }));
const due = (marks: Mark[]) => casesDue(marks, limits, T2).map((c) => `${c.kind}${c.reached}${c.term ? `T${c.term}` : ""}@${c.reachedOn}`);

describe("limits from the setup workbook", () => {
  it("reads 3, 5, 7; 4, 7, 11; 10; every 3rd late arrival; 3 late arrivals = 1 day", () => {
    expect(limits).toEqual({ absence: [3, 5, 7], excused: [4, 7, 11], long: [10], late: 3, lateDay: 3 });
  });
  it("opens no case for a limit that is missing in the workbook", () => {
    const none = limitsFrom([]);
    expect(casesDue([...days("absent", "2026-10", 12), ...days("late", "2026-11", 6)], none, T2)).toEqual([]);
  });
});

describe("absence without excuse", () => {
  it("opens at 3, 5 and 7 days, in a row or not", () => {
    expect(due(days("absent", "2026-10", 2))).toEqual([]);
    expect(due([...days("absent", "2026-09", 1), ...days("absent", "2026-10", 1), ...days("absent", "2026-11", 1)])).toEqual(["absence3@2026-11-01"]);
    expect(due(days("absent", "2026-10", 7))).toEqual(["absence3@2026-10-03", "absence5@2026-10-05", "absence7@2026-10-07"]);
  });
  it("counts the whole school year, across the terms", () => {
    expect(due([...days("absent", "2026-12", 2), ...days("absent", "2027-02", 1)])).toEqual(["absence3@2027-02-01"]);
  });
  it("goes down when an absence is excused later, and the same limit can be reached again", () => {
    const three = days("absent", "2026-10", 3);
    const excusedOne = three.map((m, i) => (i === 1 ? { ...m, status: "excused" } : m));
    expect(due(three)).toEqual(["absence3@2026-10-03"]);
    expect(due(excusedOne)).toEqual([]);
    expect(due([...excusedOne, ...days("absent", "2026-11", 1)])).toEqual(["absence3@2026-11-01"]);
  });
  it("adds one day for every 3 late arrivals in a term", () => {
    const marks = [...days("absent", "2026-10", 2), ...days("late", "2026-11", 3)];
    expect(due(marks)).toEqual(["absence3@2026-11-03", "late3T1@2026-11-03"]);
    expect(followUpCounts(marks, limits, T2)).toEqual({ absent: 2, excused: 0, late: 3, lateDays: 1, unexcused: 3 });
  });
});

describe("days counted on the case page", () => {
  it("lists absences and the late arrival that added a day", () => {
    const marks = [...days("absent", "2026-10", 2), ...days("late", "2026-11", 4), ...days("absent", "2026-12", 2)];
    expect(countedDays({ kind: "absence", reached: 3, term: 0 }, marks, limits, T2).map((m) => `${m.date} ${m.status}`)).toEqual(["2026-10-01 absent", "2026-10-02 absent", "2026-11-03 late"]);
    expect(countedDays({ kind: "late", reached: 3, term: 1 }, marks, limits, T2)).toHaveLength(3);
  });
});

describe("absence with excuse", () => {
  it("is counted separately and opens at 4, 7 and 11", () => {
    expect(due([...days("excused", "2026-10", 3), ...days("absent", "2026-11", 2)])).toEqual([]);
    expect(due(days("excused", "2026-10", 11))).toEqual(["excused4@2026-10-04", "excused7@2026-10-07", "excused11@2026-10-11"]);
  });
});

describe("repeated lateness", () => {
  it("opens at every third late arrival of the term", () => {
    expect(due(days("late", "2026-10", 6))).toEqual(["late3T1@2026-10-03", "late6T1@2026-10-06"]);
  });
  it("starts again in the second term, and so do the days it adds", () => {
    const marks = [...days("late", "2026-12", 2), ...days("late", "2027-02", 2)];
    expect(due(marks)).toEqual([]);
    expect(followUpCounts(marks, limits, T2).lateDays).toBe(0);
    expect(due([...marks, ...days("late", "2027-03", 1)])).toEqual(["late3T2@2027-03-01"]);
  });
});

describe("long absence (Ministry rule)", () => {
  it("opens at 10 real absence days without excuse, not counting days added by lateness", () => {
    const nine = [...days("absent", "2026-10", 9), ...days("late", "2026-11", 3)];
    expect(followUpCounts(nine, limits, T2).unexcused).toBe(10);
    expect(due(nine).some((c) => c.startsWith("long"))).toBe(false);
    expect(due([...nine, ...days("absent", "2026-12", 1)])).toContain("long10@2026-12-01");
  });
  it("the Principal is told at 7 and at 10 only", () => {
    const told = casesDue([...days("absent", "2026-10", 10), ...days("excused", "2026-11", 11), ...days("late", "2026-12", 6)], limits, T2).filter((c) => reachesPrincipal(c, limits));
    expect(told.map((c) => `${c.kind}${c.reached}`)).toEqual(["absence7", "long10"]);
  });
});

describe("parent calls (task 23)", () => {
  const call = (guardianId: string | null, outcome: string, reason = "absence") => ({ guardianId, outcome, reason });
  it("counts as called when a parent is reached or every guardian was tried", () => {
    expect(callState(["f", "m"], [])).toBe("open");
    expect(callState(["f", "m"], [call("f", "no_answer")])).toBe("open");
    expect(callState(["f", "m"], [call("f", "no_answer"), call("m", "not_working")])).toBe("tried");
    expect(callState(["f", "m"], [call("f", "no_answer"), call("m", "reached")])).toBe("known");
    expect(callState(["f", "m"], [call(null, "reached")])).toBe("known");
  });
  it("a call about something else does not count, and a student without guardians stays open", () => {
    expect(callState(["f"], [call("f", "reached", "behaviour")])).toBe("open");
    expect(callState([], [])).toBe("open");
  });
  it("counts days absent in a row over school days only", () => {
    const school = (d: string) => !["2026-11-06", "2026-11-07"].includes(d); // Friday, Saturday
    const marks = ["2026-11-03", "2026-11-05", "2026-11-08", "2026-11-09"].map((date) => ({ date, status: "absent" }));
    expect(daysInARow(marks, "2026-11-09", school, "2026-08-30")).toBe(3);
  });

  const registers = { building_code: "B7", classes: 2, completed: 2, last_completed_at: "07:50", bus_students: 0, bus_completed_at: null, bus_confirmed_at: null };
  const minutes = (t: string) => (t === "other day" ? null : Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const done = (absent: number, called: number, last: string | null, over = {}) =>
    callConfirmation({ ...registers, ...over }, { building_code: "B7", absent, called, last_at: last }, minutes).map((c) => formatClock(c.atMinutes));
  it("is done at the last call, or at the last register when nobody is absent", () => {
    expect(done(3, 2, "08:10")).toEqual([]);
    expect(done(3, 3, "08:25")).toEqual(["08:25"]);
    expect(done(0, 0, null)).toEqual(["07:50"]);
    expect(done(1, 1, "07:40")).toEqual(["07:50"]);
    expect(done(1, 1, "08:10", { completed: 1 })).toEqual([]);
    expect(done(1, 1, "other day")).toEqual([]);
  });
});

const B7 = { code: "B7", schedule: "A" as const, hasBus: false };
const plan = (over: Partial<DayInput>) => dayPlan({ date: DAY, setup, building: B7, confirmations: [], absence: null, now: 9 * 60, ...over });
const alerts = (items: ReturnType<typeof plan>, no: number) => items.filter((i) => i.taskNo === no).flatMap((i) => i.alerts.map((a) => `${a.level}@${formatClock(a.atMinutes)}:${a.to.join("+")}`));
const state = (items: ReturnType<typeof plan>, no: number) => items.find((i) => i.taskNo === no)?.state;

describe("task 23 in the control engine", () => {
  it("8:20 reminder to the supervisor, 8:30 Head of Office", () => {
    expect(alerts(plan({ now: 8 * 60 + 19 }), 23)).toEqual([]);
    expect(alerts(plan({ now: 8 * 60 + 20 }), 23)).toEqual(["1@08:20:assignee"]);
    expect(alerts(plan({ now: 8 * 60 + 30 }), 23)).toEqual(["1@08:20:assignee", "2@08:30:HEAD_SCO"]);
  });
  it("on time at 8:30, late after it, missed at 3:30 pm", () => {
    expect(state(plan({ confirmations: [{ taskNo: 23, slot: "", atMinutes: 510 }] }), 23)).toBe("done_on_time");
    expect(state(plan({ confirmations: [{ taskNo: 23, slot: "", atMinutes: 511 }] }), 23)).toBe("done_late");
    expect(state(plan({ now: 15 * 60 + 30 }), 23)).toBe("missed");
  });
});

describe("task 24 in the control engine (follow-up cases)", () => {
  const c = (over: Partial<DayCase> = {}): DayCase => ({
    id: "x", kind: "absence", reached: 3, term: 0, studentNo: "S00001", nameEn: "Invented", nameAr: "", classCode: "1A",
    openedOn: DAY, openedAt: 8 * 60, doneOn: null, doneAt: null, toPrincipal: false, ...over,
  });
  it("alerts the supervisor and the counsellor at once, the Head of Office at 3:30 pm", () => {
    expect(alerts(plan({ cases: [c()], now: 8 * 60 }), 24)).toEqual(["1@08:00:assignee+SOCIAL_COUNSELLOR"]);
    const late = plan({ cases: [c()], now: 15 * 60 + 30 });
    expect(state(late, 24)).toBe("missed");
    expect(alerts(late, 24)).toEqual(["1@08:00:assignee+SOCIAL_COUNSELLOR", "2@15:30:HEAD_SCO"]);
  });
  it("is done on time the same day, then leaves the list", () => {
    const done = { doneOn: DAY, doneAt: 10 * 60 };
    expect(state(plan({ cases: [c(done)] }), 24)).toBe("done_on_time");
    expect(alerts(plan({ cases: [c(done)] }), 24)).toEqual([]);
    expect(state(plan({ date: "2026-11-11", cases: [c(done)] }), 24)).toBeUndefined();
  });
  it("stays on the list and with the Head of Office on later days until it is done", () => {
    const next = plan({ date: "2026-11-11", cases: [c()], now: 7 * 60 });
    expect(state(next, 24)).toBe("missed");
    expect(alerts(next, 24).map((a) => a.slice(0, 1))).toEqual(["1", "2"]);
    expect(state(plan({ date: "2026-11-11", cases: [c({ doneOn: "2026-11-11", doneAt: 500 })] }), 24)).toBe("done_late");
  });
  it("a case opened after 3:30 pm belongs to the next school day", () => {
    const evening = c({ openedAt: 16 * 60 });
    expect(state(plan({ cases: [evening], now: 17 * 60 }), 24)).toBeUndefined();
    const next = plan({ date: "2026-11-11", cases: [evening], now: 7 * 60 });
    expect(state(next, 24)).toBe("due");
    expect(alerts(next, 24)).toEqual(["1@06:45:assignee+SOCIAL_COUNSELLOR"]);
  });
  it("the alert key stays the same from day to day and fits the receipts table", () => {
    const key = (date: string) => plan({ date, cases: [c({ kind: "late", term: 1 })], now: 9 * 60 }).find((i) => i.taskNo === 24)!.alerts[0].key;
    expect(key(DAY)).toBe(`${DAY}|B7|24|S00001_LATE3T1|L1`);
    expect(key("2026-11-11")).toBe(key(DAY));
    expect(key(DAY)).toMatch(/^\d{4}-\d{2}-\d{2}\|B[0-9]{1,2}\|[0-9]{1,2}\|([A-Z0-9_]+(:[AB])?)?\|L[1-4][a-z]?$/);
    expect(caseSlot(c({ kind: "long", reached: 10 }))).toBe("S00001_LONG10");
  });

  const notice = (over: Partial<DayCase>, date = DAY, now = 9 * 60) =>
    caseNotices(date, c(over), { setup, building: B7 }, now)?.alerts.map((a) => `${a.level}:${a.to}@${formatClock(a.atMinutes)}`);
  it("7 days: the Principal at once; 10 days: the Principal and the Head of Office at once", () => {
    expect(notice({})).toBeUndefined();
    expect(notice({ reached: 7, toPrincipal: true })).toEqual(["3:PRINCIPAL@08:00"]);
    expect(notice({ reached: 7, toPrincipal: true }, DAY, 7 * 60)).toBeUndefined();
    expect(notice({ kind: "long", reached: 10, toPrincipal: true })).toEqual(["3:PRINCIPAL@08:00", "2:HEAD_SCO@08:00"]);
  });
  it("the Principal is still told when the parents were already contacted, also on the next days", () => {
    const done = { reached: 7, toPrincipal: true, doneOn: DAY, doneAt: 8 * 60 + 5 };
    expect(notice(done)).toHaveLength(1);
    expect(notice(done, "2026-11-11")).toHaveLength(1);
  });
});

describe("contacts a case needs", () => {
  it("absence: supervisor and counsellor; lateness: one parent contact", () => {
    const none = { supervisor_contact_at: null, counsellor_contact_at: null };
    expect(missingContacts({ kind: "absence", ...none })).toEqual(["supervisor", "counsellor"]);
    expect(missingContacts({ kind: "long", ...none, supervisor_contact_at: "x" })).toEqual(["counsellor"]);
    expect(missingContacts({ kind: "late", ...none })).toEqual(["parent"]);
    expect(missingContacts({ kind: "late", ...none, supervisor_contact_at: "x" })).toEqual([]);
  });
});
