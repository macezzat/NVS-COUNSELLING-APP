/** Writes supabase/reference/roles.sql and duty_rules.sql from the app's permission table and control rules. */
import { mkdirSync, writeFileSync } from "node:fs";
import { referenceSql } from "../src/lib/auth/reference-sql";
import { dutyRulesSql } from "../src/lib/hr/duty-rules-sql";

mkdirSync("supabase/reference", { recursive: true });
writeFileSync("supabase/reference/roles.sql", referenceSql());
writeFileSync("supabase/reference/duty_rules.sql", dutyRulesSql());
console.log("Wrote supabase/reference/roles.sql and duty_rules.sql");
