import { describe, expect, it } from "vitest";
import { addDays, schoolToday } from "./school-date";

describe("schoolToday (Bahrain, UTC+3)", () => {
  it("is the same date during the school day", () => {
    expect(schoolToday(new Date("2027-02-01T04:00:00Z")).toISOString()).toBe("2027-02-01T00:00:00.000Z");
  });
  it("moves to the next date after 21:00 UTC", () => {
    expect(schoolToday(new Date("2027-02-01T21:30:00Z")).toISOString()).toBe("2027-02-02T00:00:00.000Z");
  });
  it("adds days", () => {
    expect(addDays(new Date("2027-02-01T00:00:00Z"), -1).toISOString()).toBe("2027-01-31T00:00:00.000Z");
  });
});
