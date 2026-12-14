import { describe, expect, it } from "vitest";
import { checkStaff, devLoginEnabled, normaliseEmail } from "./staff-gate";

describe("checkStaff", () => {
  it("allows active staff", () => {
    expect(checkStaff({ active: true })).toEqual({ ok: true });
  });
  it("refuses inactive staff", () => {
    expect(checkStaff({ active: false })).toEqual({ ok: false, error: "staff_inactive" });
  });
  it("refuses anyone not on the staff list", () => {
    expect(checkStaff(null)).toEqual({ ok: false, error: "not_on_staff_list" });
    expect(checkStaff(undefined)).toEqual({ ok: false, error: "not_on_staff_list" });
  });
});

describe("normaliseEmail", () => {
  it("ignores case and spaces (Microsoft may send mixed case)", () => {
    expect(normaliseEmail("  Test.Supervisor@Example.TEST ")).toBe("test.supervisor@example.test");
  });
});

describe("devLoginEnabled", () => {
  it("is off unless DEV_LOGIN=true", () => {
    expect(devLoginEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(devLoginEnabled({ NODE_ENV: "development", DEV_LOGIN: "1" })).toBe(false);
    expect(devLoginEnabled({ NODE_ENV: "development", DEV_LOGIN: "true" })).toBe(true);
    expect(devLoginEnabled({ NODE_ENV: "test", DEV_LOGIN: "true" })).toBe(true);
  });
  it("refuses to run in production", () => {
    expect(() => devLoginEnabled({ NODE_ENV: "production", DEV_LOGIN: "true" })).toThrow(/production/);
    expect(devLoginEnabled({ NODE_ENV: "production" })).toBe(false);
  });
});
