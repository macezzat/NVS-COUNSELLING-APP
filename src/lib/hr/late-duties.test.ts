import { describe, expect, it } from "vitest";
import { readYearSetup } from "@/lib/setup/parse-workbook";
import { buildXlsx, controlTestSheets } from "@/lib/setup/test-workbook";
import type { YearSetup } from "@/lib/setup/types";
import { type DutyLevel, dutyLevels, lateDuties } from "./late-duties";

const DAY = "2026-11-10"; // a Tuesday in term, schedule A bells: 17 at 6:45, 18 at 7:15, 22 at 8:00, 23 at 8:30, 38 at 14:00
const setupFor = (): YearSetup => {
  const { setup, issues } = readYearSetup(buildXlsx(controlTestSheets(DAY)));
  if (!setup) throw new Error(JSON.stringify(issues.filter((i) => i.level === "error")));
  return setup;
};
const SETUP = setupFor();
const B7 = { code: "B7", schedule: "A" as const, hasBus: false };
const at = (h: number, m: number) => h * 60 + m;
const levels = (confirmations: { taskNo: number; slot: string; atMinutes: number }[], over = {}) =>
  dutyLevels({ date: DAY, setup: SETUP, building: B7, confirmations, absence: null, ...over });
const of = (list: DutyLevel[], no: number, slot = "") => list.find((d) => d.taskNo === no && d.slot === slot)!;

describe("late duties", () => {
  it("a duty done before its reminder reached no level", () => {
    expect(of(levels([{ taskNo: 18, slot: "", atMinutes: at(7, 9) }]), 18).level).toBe(0);
  });

  it("done after the reminder but before the Head of Office: level 1, not kept", () => {
    const l = levels([{ taskNo: 18, slot: "", atMinutes: at(7, 18) }]);
    expect(of(l, 18)).toMatchObject({ level: 1, doneMinutes: at(7, 18) });
    expect(lateDuties(l).some((d) => d.taskNo === 18)).toBe(false);
  });

  it("an alert at the same minute as the confirmation had not yet gone out", () => {
    expect(of(levels([{ taskNo: 18, slot: "", atMinutes: at(7, 20) }]), 18).level).toBe(1);
    expect(of(levels([{ taskNo: 18, slot: "", atMinutes: at(7, 21) }]), 18).level).toBe(2);
  });

  it("a missed duty reached every level of its rule and is kept", () => {
    const l = levels([]);
    expect(of(l, 18)).toMatchObject({ level: 2, doneMinutes: null });
    expect(of(l, 38)).toMatchObject({ level: 2, doneMinutes: null });
    expect(lateDuties(l).map((d) => `${d.taskNo}${d.slot ? ":" + d.slot : ""}`)).toContain("26:BRK_START");
  });

  it("a period change has only the bell reminder, so it is never kept", () => {
    expect(of(levels([]), 25, "P1_END").level).toBe(1);
  });

  it("the third late arrival in a month reaches HR", () => {
    const l = levels([{ taskNo: 17, slot: "", atMinutes: at(6, 55) }], { earlierLateArrivals: 2 });
    expect(of(l, 17).level).toBe(4);
    expect(of(levels([{ taskNo: 17, slot: "", atMinutes: at(6, 55) }], { earlierLateArrivals: 1 }), 17).level).toBe(2);
  });

  it("gives nothing when the supervisor was absent and nobody covered", () => {
    expect(levels([], { absence: { supervisorAbsent: true, coverAssignedAt: null } })).toEqual([]);
  });

  it("counts the cover's day like the supervisor's", () => {
    expect(of(levels([], { absence: { supervisorAbsent: true, coverAssignedAt: at(6, 50) } }), 18).level).toBe(2);
  });
});

describe("database duty rules", () => {
  it("supabase/reference/duty_rules.sql matches the control engine (run npm run gen:reference)", async () => {
    const { readFileSync } = await import("node:fs");
    const { dutyRulesSql } = await import("./duty-rules-sql");
    expect(readFileSync("supabase/reference/duty_rules.sql", "utf8").replaceAll("\r\n", "\n")).toBe(dutyRulesSql());
  });
});
