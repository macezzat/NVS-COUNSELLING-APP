import { describe, expect, it } from "vitest";
import { diffSetup, formatMessage } from "./diff";
import { readYearSetup } from "./parse-workbook";
import { buildXlsx, inventedSheets } from "./test-workbook";
import type { YearSetup } from "./types";

const invented = (): YearSetup => {
  const { setup } = readYearSetup(buildXlsx(inventedSheets()));
  if (!setup) throw new Error("invented workbook should import");
  return setup;
};

describe("diffSetup", () => {
  it("lists everything as added for a year not yet in the app", () => {
    const next = invented();
    const d = diffSetup(null, next);
    expect(d.newYear).toBe(true);
    expect(d.yearFields).toEqual([]);
    expect(d.buildings.added).toEqual(["B6", "B7"]);
    expect(d.classes.added).toEqual(["5A", "6A", "1A"]);
    expect(d.holders.added.length).toBe(next.holders.length);
  });

  it("finds nothing to change when the same workbook is imported again", () => {
    const d = diffSetup(invented(), invented());
    expect(d.newYear).toBe(false);
    expect(d.yearFields).toEqual([]);
    for (const s of [d.calendar, d.bells, d.buildings, d.classes, d.targets, d.routine, d.holders]) {
      expect(s).toEqual({ added: [], changed: [], removed: [] });
    }
  });

  it("reports added, changed and removed rows on their natural keys", () => {
    const before = invented();
    const after = invented();
    after.year.firstDay = "2026-08-31";
    after.classes = after.classes.filter((c) => c.code !== "6A");
    after.classes[0] = { ...after.classes[0], students: 99 };
    after.classes.push({ ...after.classes[0], code: "5B" });
    after.bells[0] = { ...after.bells[0], timeA: "06:50" };
    const d = diffSetup(before, after);
    expect(d.yearFields).toEqual(["firstDay"]);
    expect(d.classes).toEqual({ added: ["5B"], changed: ["5A"], removed: ["6A"] });
    expect(d.bells.changed).toEqual([before.bells[0].code]);
  });

  it("does not depend on key order (the database stores the parsed workbook as jsonb)", () => {
    const reorder = <T extends object>(rows: T[]) =>
      rows.map((r) => Object.fromEntries(Object.entries(r).reverse()) as T);
    const stored = invented();
    const fromDatabase: YearSetup = {
      ...stored,
      year: Object.fromEntries(Object.entries(stored.year).reverse()) as YearSetup["year"],
      calendar: reorder(stored.calendar),
      bells: reorder(stored.bells),
      buildings: reorder(stored.buildings),
      classes: reorder(stored.classes),
      targets: reorder(stored.targets),
      routine: reorder(stored.routine),
    };
    const d = diffSetup(invented(), fromDatabase);
    expect(d.yearFields).toEqual([]);
    expect([d.calendar, d.bells, d.buildings, d.classes, d.targets, d.routine].every((x) => x.changed.length === 0)).toBe(true);
  });

  it("ignores building emails, which are stored as role assignments", () => {
    const before = invented();
    before.buildings = before.buildings.map((b) => ({ ...b, supervisorEmail: null, counsellorEmail: null }));
    expect(diffSetup(before, invented()).buildings.changed).toEqual([]);
  });

  it("shows a role held by someone else as changed, and a new holder as added", () => {
    const before = invented();
    const after = invented();
    const head = after.holders.findIndex((h) => h.roleCode === "HEAD_SCO");
    after.holders[head] = { ...after.holders[head], email: "new.head@nvs-dev.test", name: "New Head" };
    before.holders = before.holders.filter((h) => h.roleCode !== "ATT_CHECKER");
    const d = diffSetup(before, after);
    expect(d.holders.changed).toEqual(["HEAD_SCO: New Head"]);
    expect(d.holders.added).toEqual(["ATT_CHECKER: Test Checker"]);
  });
});

describe("formatMessage", () => {
  it("fills placeholders and keeps unknown ones", () => {
    expect(formatMessage("Sheet {sheet} has {n} rows {x}", { sheet: "Year", n: 3 })).toBe("Sheet Year has 3 rows {x}");
  });
});

describe("issue messages", () => {
  it("every issue code the reader can report has an English and an Arabic message", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/setup/parse-workbook.ts", "utf8");
    const codes = new Set([...source.matchAll(/out\.(?:error|warn)\(\s*[\w.]+,\s*"(\w+)"/g)].map((m) => m[1]));
    codes.add("not_xlsx");
    expect(codes.size).toBeGreaterThan(30);
    const en = (await import("@/i18n/dictionaries/en.json")).default.setup.issueText as Record<string, string>;
    const ar = (await import("@/i18n/dictionaries/ar.json")).default.setup.issueText as Record<string, string>;
    for (const code of codes) {
      expect(en[code], code).toBeTruthy();
      expect(ar[code], code).toBeTruthy();
    }
  });
});
