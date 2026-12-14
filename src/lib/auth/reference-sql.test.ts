import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLE_CODES } from "./permissions";
import { referenceSql } from "./reference-sql";
import { ROLE_NAMES } from "./roles";

describe("database permission table", () => {
  it("supabase/reference/roles.sql matches the app's rules (run npm run gen:reference)", () => {
    expect(readFileSync("supabase/reference/roles.sql", "utf8").replaceAll("\r\n", "\n")).toBe(referenceSql());
  });

  it("every role has an English and an Arabic name", () => {
    for (const code of ROLE_CODES) {
      expect(ROLE_NAMES[code].en.trim()).not.toBe("");
      expect(ROLE_NAMES[code].ar.trim()).not.toBe("");
    }
  });

  it("gives the confidential register only to supervisors, counsellors and HEAD_SCO", () => {
    const sql = referenceSql();
    const holders = [...sql.matchAll(/\('([A-Z0-9_]+)', 'confidential\.read'\)/g)].map((m) => m[1]).sort();
    expect(holders).toEqual(["BUILDING_SUPERVISOR", "HEAD_SCO", "SOCIAL_COUNSELLOR"]);
  });
});
