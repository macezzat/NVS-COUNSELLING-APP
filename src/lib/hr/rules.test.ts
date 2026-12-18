import { describe, expect, it } from "vitest";
import { isSchoolDay } from "@/lib/setup/school-days";
import {
  type CaseFacts, type HrLimits, addMonths, archived, caseDates, complaintDue, counts, daysLeft, hrLimits, levelNow, liftMonths, nextSteps,
} from "./rules";

const LIMITS: HrLimits = { escMonths: 6, startDays: 7, decideDays: 15, knownDays: 30, complaintDays: 7, liftShort: 6, liftLong: 12 };
// Friday and Saturday weekend; Eid holiday 20 to 23 Mar 2027.
const working = (d: string) => isSchoolDay(d, [5, 6], [{ nameEn: "Eid", nameAr: "", kind: "Public holiday", from: "2027-03-20", to: "2027-03-23", noSchool: true }]);

describe("months", () => {
  it("adds calendar months and keeps to the last day of a shorter month (as Postgres)", () => {
    expect(addMonths("2026-12-17", 6)).toBe("2027-06-17");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-03-15", 12)).toBe("2028-03-15");
  });
});

describe("escalations count for six months", () => {
  it("counts until the day six months later, not on it", () => {
    expect(counts("2026-09-10", "2027-03-09", 6, false)).toBe(true);
    expect(counts("2026-09-10", "2027-03-10", 6, false)).toBe(false);
  });

  it("counts across school years", () => {
    expect(counts("2027-05-20", "2027-09-05", 6, false)).toBe(true);
  });

  it("without ESC_MONTHS counts the school year, as before", () => {
    expect(counts("2026-09-10", "2027-06-01", null, true)).toBe(true);
    expect(counts("2026-05-10", "2026-09-01", null, false)).toBe(false);
  });

  it("gives the next level from those still counting, not cancelled, at most 4", () => {
    const e = (issuedOn: string, cancelled = false) => ({ issuedOn, sameYear: true, cancelled });
    expect(levelNow([], "2027-03-01", 6)).toBe(1);
    expect(levelNow([e("2026-09-01"), e("2026-10-01"), e("2026-11-01", true)], "2027-03-15", 6)).toBe(2);
    expect(levelNow([e("2026-12-01"), e("2027-01-01"), e("2027-02-01"), e("2027-03-01")], "2027-03-15", 6)).toBe(4);
  });
});

describe("time limits", () => {
  const facts = (over: Partial<CaseFacts> = {}): CaseFacts => ({ kind: "hr", knownOn: "2027-03-01", steps: {}, decision: null, withdrawn: false, ...over });

  it("asks for the fault in writing within 7 days and the decision by the earlier limit", () => {
    expect(caseDates(facts(), LIMITS, working)).toMatchObject({ startBy: "2027-03-08", decideBy: "2027-03-31" });
    expect(caseDates(facts({ steps: { fault: "2027-03-02", hearing: "2027-03-10" } }), LIMITS, working).decideBy).toBe("2027-03-25");
    expect(caseDates(facts({ steps: { fault: "2027-03-02", hearing: "2027-03-20" } }), LIMITS, working).decideBy).toBe("2027-03-31");
  });

  it("counts the complaint in working days, over weekends and holidays", () => {
    // Told Thursday 18 Mar: Sun 21 to Tue 23 are Eid, Fri and Sat weekend.
    expect(complaintDue("2027-03-18", 7, working)).toBe("2027-04-01");
    // Told Sunday 7 Mar: Mon to Thu, then Sun to Tue.
    expect(complaintDue("2027-03-07", 7, working)).toBe("2027-03-16");
  });

  it("lifts warnings and notices after 6 months, the other penalties after 12, nothing for dismissal", () => {
    expect(liftMonths("verbal_warning", LIMITS)).toBe(6);
    expect(liftMonths("written_warning", LIMITS)).toBe(6);
    expect(liftMonths("suspension", LIMITS)).toBe(12);
    expect(liftMonths("dismissal", LIMITS)).toBeNull();
    expect(liftMonths("none", LIMITS)).toBeNull();
  });

  it("gives no dates without the targets", () => {
    expect(caseDates(facts({ steps: { told: "2027-03-02" }, decision: "written_notice" }), hrLimits([]), working)).toEqual({
      startBy: null, decideBy: null, complaintBy: null, liftFrom: null,
    });
  });
});

describe("steps in order", () => {
  const hr = (steps: CaseFacts["steps"], decision: CaseFacts["decision"] = null): CaseFacts => ({ kind: "hr", knownOn: "2027-03-01", steps, decision, withdrawn: false });
  const next = (c: CaseFacts, today: string) => nextSteps(c, today, caseDates(c, LIMITS, working));

  it("starts with the fault, then the answer and the hearing, then the decision", () => {
    expect(next(hr({}), "2027-03-02")).toEqual(["fault"]);
    expect(next(hr({ fault: "2027-03-02" }), "2027-03-03")).toEqual(["answer", "hearing"]);
    expect(next(hr({ fault: "2027-03-02", hearing: "2027-03-05" }), "2027-03-06")).toEqual(["answer", "decision"]);
  });

  it("after a penalty: told, then a complaint within its days, then lifting after the period", () => {
    const decided = { fault: "2027-03-02", answer: "2027-03-03", hearing: "2027-03-05", decision: "2027-03-08" };
    expect(next(hr(decided, "written_notice"), "2027-03-08")).toEqual(["told"]);
    const told = { ...decided, told: "2027-03-09" };
    expect(next(hr(told, "written_notice"), "2027-03-18")).toEqual(["complaint"]);
    expect(next(hr(told, "written_notice"), "2027-03-19")).toEqual([]);
    expect(next(hr({ ...told, complaint: "2027-03-10" }, "written_notice"), "2027-09-08")).toEqual(["complaint_answer"]);
    expect(next(hr({ ...told, complaint: "2027-03-10", complaint_answer: "2027-03-12" }, "written_notice"), "2027-09-08")).toEqual(["lifted"]);
    expect(next(hr({ ...told, lifted: "2027-09-08" }, "written_notice"), "2027-09-09")).toEqual([]);
  });

  it("asks nothing more after a decision without penalty", () => {
    expect(next(hr({ fault: "2027-03-02", hearing: "2027-03-05", decision: "2027-03-08" }, "none"), "2027-03-09")).toEqual([]);
  });

  it("the Principal's written warning starts at told", () => {
    const c: CaseFacts = { kind: "principal", knownOn: "2027-03-01", steps: {}, decision: "written_warning", withdrawn: false };
    expect(next(c, "2027-03-01")).toEqual(["told"]);
    expect(caseDates({ ...c, steps: { told: "2027-03-02" } }, LIMITS, working).liftFrom).toBe("2027-09-01");
    expect(caseDates(c, LIMITS, working).startBy).toBeNull();
  });
});

describe("archive", () => {
  const c = (over: Partial<CaseFacts>): CaseFacts => ({ kind: "hr", knownOn: "2027-03-01", steps: { decision: "2027-03-08" }, decision: "none", withdrawn: false, ...over });

  it("closes a case when lifted or withdrawn", () => {
    expect(archived(c({ decision: "written_notice", steps: { lifted: "2027-09-09" } }), "2027-09-09", LIMITS)).toBe(true);
    expect(archived(c({ withdrawn: true, decision: null, steps: {} }), "2027-03-02", LIMITS)).toBe(true);
  });

  it("closes a case with nothing to lift six months after the decision", () => {
    expect(archived(c({}), "2027-09-07", LIMITS)).toBe(false);
    expect(archived(c({}), "2027-09-08", LIMITS)).toBe(true);
    expect(archived(c({ decision: "dismissal" }), "2027-09-08", LIMITS)).toBe(true);
  });

  it("keeps a penalty open until HR lifts it", () => {
    expect(archived(c({ decision: "suspension" }), "2029-01-01", LIMITS)).toBe(false);
  });

  it("counts days left", () => {
    expect(daysLeft("2027-03-01", "2027-03-08")).toBe(7);
    expect(daysLeft("2027-03-10", "2027-03-08")).toBe(-2);
  });
});
