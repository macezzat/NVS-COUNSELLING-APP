import { describe, expect, it } from "vitest";
import {
  buildingEventTimes,
  eventTime,
  formatClock,
  parseClock,
  schedulesOf,
  UnknownBellEventError,
  type BellTable,
} from "./bell";

// Values copied from 00-FRM-03 Annual Setup Workbook 2026-27, sheet Bell Schedules.
const table: BellTable = {
  DAY_START: { A: "06:45:00", B: "06:45:00" },
  ATT_DEADLINE: { A: "08:00:00", B: "08:00:00" },
  CALLS_DEADLINE: { A: "08:30:00", B: "08:30:00" },
  P3_START: { A: "09:45:00", B: "09:15:00" },
  BRK_START: { A: "09:10:00", B: "10:00:00" },
  P7_START: { B: "13:00:00" },
  DIS_START: { A: "13:00:00", B: "13:40:00" },
};

describe("clock helpers", () => {
  it("parses HH:MM and HH:MM:SS", () => {
    expect(parseClock("06:45")).toBe(405);
    expect(parseClock("13:40:00")).toBe(820);
  });
  it("rejects invalid times", () => {
    expect(() => parseClock("25:00")).toThrow();
    expect(() => parseClock("7.15")).toThrow();
  });
  it("formats minutes", () => {
    expect(formatClock(405)).toBe("06:45");
    expect(() => formatClock(24 * 60)).toThrow();
  });
});

describe("eventTime", () => {
  it("uses the right schedule", () => {
    expect(formatClock(eventTime(table, "P3_START", "A")!)).toBe("09:45");
    expect(formatClock(eventTime(table, "P3_START", "B")!)).toBe("09:15");
  });
  it("applies negative offsets (Routine: attendance check at ATT_DEADLINE -10)", () => {
    expect(formatClock(eventTime(table, "ATT_DEADLINE", "A", -10)!)).toBe("07:50");
    expect(formatClock(eventTime(table, "CALLS_DEADLINE", "B", -25)!)).toBe("08:05");
  });
  it("returns null when the schedule has no such event", () => {
    expect(eventTime(table, "P7_START", "A")).toBeNull();
  });
  it("throws for an unknown code", () => {
    expect(() => eventTime(table, "NOT_A_CODE", "A")).toThrow(UnknownBellEventError);
  });
});

describe("buildingEventTimes", () => {
  it("expands A+B (Building 6) to both schedules", () => {
    expect(schedulesOf("A+B")).toEqual(["A", "B"]);
    expect(buildingEventTimes(table, "BRK_START", "A+B").map((t) => formatClock(t.minutes))).toEqual([
      "09:10",
      "10:00",
    ]);
  });
  it("leaves out schedules without the event", () => {
    expect(buildingEventTimes(table, "P7_START", "A+B")).toEqual([{ schedule: "B", minutes: 780 }]);
    expect(buildingEventTimes(table, "P7_START", "A")).toEqual([]);
  });
});
